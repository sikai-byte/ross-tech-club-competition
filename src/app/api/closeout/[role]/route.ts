import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildHandoffCsv, buildOperationalArchive, closeoutExports, handoffScopes, isCloseoutHttpsUrl,
  type CloseoutState,
} from "@/lib/closeout/model";
import { closeoutAccess, closeoutEnabled } from "@/lib/closeout/server";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
const MAX_BODY_BYTES = 128 * 1024;
const text = (length: number) => z.string().trim().max(length).default("");
const checked = z.unknown().transform((value) => value === "on" || value === "yes" || value === "true");
const url = text(2000).refine((value) => !value || isCloseoutHttpsUrl(value), "Enter a valid HTTPS URL.")
  .transform((value) => value || null);
const team = z.string().uuid();
const note = z.string().trim().min(1, "Enter a reason.").max(2000);

const inputSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save_settings"), survey_url: url, survey_published: checked, recap_summary: text(8000),
    recap_published: checked, showcase_published: checked, retention_policy_summary: text(4000),
    pii_retention_until: z.union([z.literal(""), z.string().datetime({ offset: true })]).default("")
      .transform((value) => value || null),
    handover_owner: text(200), handover_notes: text(4000),
  }),
  z.object({
    action: z.literal("upsert_handoff"), team, team_consent_verified: checked, team_consent_note: text(2000),
    security_review_passed: checked, security_review_note: text(2000), agreement_scope_verified: checked,
    sponsor_repo_access_approved: checked, sponsor_repo_access_scope: z.enum(handoffScopes).default("none"),
    sponsor_access_granted: checked, public_repo_visibility_approved: checked, public_repo_url: url,
    handoff_notes: text(2000),
  }),
  z.object({
    action: z.literal("upsert_showcase"), team, product_title: text(160), approved_summary: text(4000),
    award_label: text(120), walkthrough_url: url, demo_url: url, public_repo_url: url,
    team_consented: checked, organizer_approved: checked, display_order: z.coerce.number().int().min(0).max(2147483647).default(0),
  }),
  z.object({ action: z.literal("record_pii_purge"), note }),
  z.object({ action: z.literal("archive_event"), note }),
  z.object({
    action: z.literal("create_next_year_event"),
    slug: z.string().max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Enter a lowercase slug with hyphens."),
    name: z.string().trim().min(1).max(160),
  }),
]);

type Context = { params: Promise<{ role: string }> };
function failure(status: number, error = status === 404 ? "Not found." : "Closeout access is unavailable.") {
  return NextResponse.json({ error }, { status, headers });
}

export async function POST(request: Request, { params }: Context) {
  if (!closeoutEnabled() || (await params).role !== "organizer") return failure(404);
  const access = await closeoutAccess();
  if (!access.ok) return failure(access.status);
  if (request.headers.get("origin") !== new URL(request.url).origin) return failure(403);
  const length = request.headers.get("content-length");
  if (!length || !/^\d+$/.test(length)) return failure(411, "A valid Content-Length is required.");
  if (Number(length) > MAX_BODY_BYTES) return failure(413, "Request body is too large.");

  const form = await request.formData().catch(() => null);
  const parsed = inputSchema.safeParse(form && Object.fromEntries(form));
  if (!parsed.success) return failure(400, parsed.error.issues[0]?.message ?? "Invalid closeout action.");

  const { db, scope } = access;
  const input = parsed.data;
  const result = await (async () => {
    switch (input.action) {
      case "save_settings": {
        const { action, ...p_input } = input;
        return db.rpc(`closeout_${action}`, { ...scope, p_input });
      }
      case "upsert_handoff":
      case "upsert_showcase": {
        const { action, team: p_team_id, ...p_input } = input;
        const rpc = action === "upsert_handoff" ? "closeout_upsert_handoff" : "closeout_upsert_showcase_entry";
        return db.rpc(rpc, { ...scope, p_team_id, p_input });
      }
      case "archive_event":
      case "record_pii_purge":
        return db.rpc(`closeout_${input.action}`, { ...scope, p_note: input.note });
      case "create_next_year_event":
        return db.rpc("closeout_create_next_year_event", { ...scope, p_new_slug: input.slug, p_new_name: input.name });
    }
  })();

  if (result.error) {
    const constraintErrors: Record<string, string> = {
      handoff_sponsor_prerequisites: "Verify team consent, security review, and agreement scope before approving sponsor access.",
      handoff_grant_approval: "Approve sponsor repo access and select a scope before recording a grant.",
      handoff_public_prerequisites: "Verify team consent and security review before approving public repo visibility.",
      showcase_approval_requires_consent: "Record team consent before approving this showcase entry.",
      showcase_approval_requires_content: "Enter a product title and approved summary before approving this showcase entry.",
    };
    if (result.error.code === "42501") return failure(403);
    if (result.error.code === "23505") return failure(409, "This event slug is already in use.");
    if (result.error.code === "23514") {
      const constraint = Object.keys(constraintErrors).find((key) => result.error?.message.includes(key));
      return failure(400, constraint ? constraintErrors[constraint] : "Check the publication fields and HTTPS URLs.");
    }
    if (result.error.code === "P0001") return failure(400, result.error.message);
    return failure(500, "Could not save this closeout change.");
  }
  return NextResponse.json({ ok: true }, { headers });
}

export async function GET(request: Request, { params }: Context) {
  if (!closeoutEnabled() || (await params).role !== "organizer") return failure(404);
  const access = await closeoutAccess();
  if (!access.ok) return failure(access.status);
  const { db, scope } = access;
  const exportType = z.enum(closeoutExports).safeParse(new URL(request.url).searchParams.get("export"));
  if (!exportType.success) return failure(400, "Unknown closeout export.");

  const { data, error } = await db.rpc("closeout_organizer_state", scope);
  if (error || !data) return failure(error?.code === "42501" ? 403 : 500, "Could not load closeout records.");
  const state = data as CloseoutState;
  const csv = exportType.data === "handoff_csv";
  const body = csv ? buildHandoffCsv(state) : JSON.stringify(buildOperationalArchive(state), null, 2);
  const audit = await db.rpc("closeout_log_export", { ...scope, p_export_type: exportType.data });
  if (audit.error) return failure(audit.error.code === "42501" ? 403 : 500, "Could not audit this export.");
  return new Response(body, { headers: {
    ...headers,
    "Content-Type": csv ? "text/csv; charset=utf-8" : "application/json; charset=utf-8",
    "Content-Disposition": csv ? 'attachment; filename="sponsor-handoff.csv"' : 'attachment; filename="operational-archive.json"',
    "X-Content-Type-Options": "nosniff",
  } });
}
