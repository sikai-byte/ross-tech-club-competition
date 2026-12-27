import { NextResponse } from "next/server";
import { z } from "zod";
import {
  formatCashAmount,
  isGitHubRepoUrl,
  isSafeHttpsUrl,
  rankFinalsTeams,
  type FinalsDeliberation,
} from "@/lib/finals/model";
import { finalsAccess } from "@/lib/finals/server";

const MAX_BODY_BYTES = 128 * 1024;
const roles = z.enum(["participant", "judge", "organizer"]);
const id = z.string().uuid();
const timestamp = z.string().datetime({ offset: true });
const reason = z.string().trim().min(1, "Enter a reason.").max(2000);
const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

const githubUrl = z
  .string()
  .trim()
  .refine(isGitHubRepoUrl, "Enter an HTTPS GitHub repository URL (https://github.com/owner/repo).");
const httpsUrl = z
  .string()
  .trim()
  .refine(isSafeHttpsUrl, "Enter a valid HTTPS URL (https://...).");
const optionalHttpsUrl = z
  .string()
  .trim()
  .transform((value) => (value ? value : null))
  .refine((value) => value === null || isSafeHttpsUrl(value), "Enter a valid HTTPS URL (https://...).");

const checkboxBool = (value: FormDataEntryValue | null) => value === "yes" || value === "true" || value === "on";

const cashCentsFromForm = z
  .string()
  .trim()
  .transform((value) => {
    if (!value) return null;
    if (!/^\d+(\.\d{1,2})?$/.test(value)) return Number.NaN;
    return Math.round(Number(value) * 100);
  })
  .refine(
    (value) => value === null || (Number.isInteger(value) && value >= 0 && value <= 100_000_000),
    "Enter a non-negative dollar amount (e.g. 2500 or 2500.00)."
  );

const schemas = {
  configure: z.object({ due: timestamp, live_demo_requested: z.boolean() }),
  submit_links: z.object({
    repo_url: githubUrl,
    walkthrough_url: httpsUrl,
    live_demo_url: optionalHttpsUrl,
    demo_instructions: z.string().trim().max(4000),
    private_repo_confirmed: z.literal(true, {
      errorMap: () => ({ message: "Confirm that your repository remains private pending organizer review." }),
    }),
  }),
  override_links: z.object({
    team: id,
    repo_url: githubUrl,
    walkthrough_url: httpsUrl,
    live_demo_url: optionalHttpsUrl,
    demo_instructions: z.string().trim().max(4000),
    reason,
  }),
  schedule: z
    .object({
      team: id,
      slot_order: z.coerce.number().int().min(1).max(999),
      starts_at: timestamp,
      ends_at: timestamp,
      room: z.string().trim().max(200),
      notes: z.string().trim().max(1000),
    })
    .refine((value) => Date.parse(value.ends_at) > Date.parse(value.starts_at), {
      message: "Demo end time must be after start time.",
    }),
  rubric: z.object({
    weights: z
      .array(z.number().int().min(1).max(100))
      .length(5)
      .refine((weights) => weights.reduce((sum, weight) => sum + weight, 0) === 100, "Weights must sum to 100."),
  }),
  check_access: z.object({ submission: id, access_notes: z.string().trim().max(1000) }),
  assign: z.object({ submission: id, judge: id, due: timestamp }),
  conflict: z.object({ submission: id, judge: id, due: timestamp, reason }),
  open: z.object({}),
  draft_review: z.object({
    id,
    scores: z.array(z.number().int().min(0).max(5)).length(5),
    notes: z.string().max(4000),
  }),
  submit_review: z.object({
    id,
    scores: z.array(z.number().int().min(1).max(5)).length(5),
    notes: z.string().max(4000),
  }),
  recuse: z.object({ id, reason }),
  reopen: z.object({ id, due: timestamp, reason }),
  reschedule: z.object({ id, due: timestamp, reason }),
  exclude: z.object({ id, reason }),
  save_award: z.object({
    team: id,
    category: z.enum(["main", "special"]),
    rank_order: z.coerce.number().int().min(1).max(99),
    label: z.string().trim().min(1, "Enter an award label.").max(120),
    cash_amount_cents: cashCentsFromForm,
    sponsor_confirmed: z.boolean(),
    notes: z.string().trim().max(1000),
  }),
  remove_award: z.object({ id }),
  publish_results: z.object({ reason }),
  update_consent: z.object({
    consent: z.boolean(),
    public_title: z.string().trim().max(160),
    public_summary: z.string().trim().max(2000),
    share_walkthrough: z.boolean(),
    share_live_demo: z.boolean(),
  }),
  approve_gallery: z.object({ team: id, reason }),
  revoke_gallery: z.object({ team: id, reason }),
  publish_gallery: z.object({ publish: z.boolean(), reason }),
};

const actions: Record<z.infer<typeof roles>, readonly (keyof typeof schemas)[]> = {
  participant: ["submit_links", "update_consent"],
  judge: ["draft_review", "submit_review", "recuse"],
  organizer: [
    "configure",
    "override_links",
    "schedule",
    "rubric",
    "check_access",
    "assign",
    "conflict",
    "open",
    "reopen",
    "reschedule",
    "exclude",
    "save_award",
    "remove_award",
    "publish_results",
    "approve_gallery",
    "revoke_gallery",
    "publish_gallery",
  ],
};

type Context = { params: Promise<{ role: string }> };

function failure(status: number, error = status === 404 ? "Not found." : "Finals access is unavailable.") {
  return NextResponse.json({ error }, { status, headers });
}

export async function POST(request: Request, { params }: Context) {
  const role = roles.safeParse((await params).role);
  if (!role.success) return failure(404);
  const access = await finalsAccess(role.data);
  if (!access.ok) return failure(access.status);
  if (request.headers.get("origin") !== new URL(request.url).origin) return failure(403);
  const length = request.headers.get("content-length");
  if (!length || !/^\d+$/.test(length)) return failure(411, "A valid Content-Length is required.");
  if (Number(length) > MAX_BODY_BYTES) return failure(413, "Request body is too large.");

  const form = await request.formData().catch(() => null);
  const rawAction = form?.get("action");
  if (!form || typeof rawAction !== "string" || !actions[role.data].includes(rawAction as keyof typeof schemas)) {
    return failure(400, "Invalid action.");
  }
  const action = rawAction as keyof typeof schemas;

  const raw: Record<string, unknown> = {
    ...Object.fromEntries(form),
    weights: form.getAll("weight").map(Number),
    scores: form.getAll("score").map(Number),
    live_demo_requested: checkboxBool(form.get("live_demo_requested")),
    private_repo_confirmed: checkboxBool(form.get("private_repo_confirmed")),
    sponsor_confirmed: checkboxBool(form.get("sponsor_confirmed")),
    consent: checkboxBool(form.get("consent")),
    share_walkthrough: checkboxBool(form.get("share_walkthrough")),
    share_live_demo: checkboxBool(form.get("share_live_demo")),
    publish: form.get("publish") === null ? true : checkboxBool(form.get("publish")),
    live_demo_url: typeof form.get("live_demo_url") === "string" ? form.get("live_demo_url") : "",
    demo_instructions: typeof form.get("demo_instructions") === "string" ? form.get("demo_instructions") : "",
    access_notes: typeof form.get("access_notes") === "string" ? form.get("access_notes") : "",
    room: typeof form.get("room") === "string" ? form.get("room") : "",
    notes: typeof form.get("notes") === "string" ? form.get("notes") : "",
    public_title: typeof form.get("public_title") === "string" ? form.get("public_title") : "",
    public_summary: typeof form.get("public_summary") === "string" ? form.get("public_summary") : "",
    cash_amount_cents: typeof form.get("cash_dollars") === "string" ? form.get("cash_dollars") : "",
  };

  const parsed = schemas[action].safeParse(raw);
  if (!parsed.success) {
    return failure(400, parsed.error.issues[0]?.message ?? "Check the form values.");
  }

  const { db, scope } = access;
  const { error } = await db.rpc("finals_mutate", { ...scope, p_action: action, p_input: parsed.data });
  if (error) {
    return failure(
      error.code === "P0001" || error.code === "23505" ? 409 : 503,
      error.code === "P0001"
        ? error.message
        : error.code === "23505"
          ? "A duplicate entry already exists for this record."
          : "Could not save this change."
    );
  }
  return NextResponse.json({ ok: true }, { headers });
}

function csvCell(value: string | number | null) {
  const text = String(value ?? "");
  return '"' + (/^[\s]*[=+\-@\t\r]/.test(text) ? "'" + text : text).replaceAll('"', '""') + '"';
}

export async function GET(request: Request, { params }: Context) {
  const role = roles.safeParse((await params).role);
  if (!role.success || role.data !== "organizer") return failure(404);
  const access = await finalsAccess("organizer");
  if (!access.ok) return failure(access.status);
  const query = new URL(request.url).searchParams;
  if (!query.has("export")) return failure(404);

  const { db, scope } = access;
  const { data, error } = await db.rpc("finals_read", { ...scope, p_view: "organizer" });
  if (error || !data) return failure(503);
  const { error: auditError } = await db.rpc("finals_audit_export", scope);
  if (auditError) return failure(503);

  const deliberation = data as FinalsDeliberation;
  const ranked = rankFinalsTeams(deliberation.teams);
  const rows: (string | number | null)[][] = [
    [
      "Rank",
      "Tie status",
      "Team number",
      "Team name",
      "Demo slot",
      "Submission status",
      "Version",
      "Access checked",
      "Eligible reviews",
      "Completed reviews",
      "Excluded reviews",
      "Weighted average",
      "Working prototype avg",
      "Business value avg",
      "Awards",
      "Gallery status",
    ],
  ];

  for (const item of ranked) {
    const { team, stats, rank, tieBreak } = item;
    const latest = team.versions[0];
    const awardsText = team.awards
      .map((aw) => {
        const cash = formatCashAmount(aw.cash_amount_cents);
        return `${aw.category === "special" ? "[Special] " : ""}${aw.label}${cash ? ` (${cash})` : ""}`;
      })
      .join("; ");
    const galleryStatus = !team.gallery?.team_consented_at
      ? "Not consented"
      : team.gallery.organizer_approved_at
        ? "Consented & approved"
        : "Consented (pending approval)";
    rows.push([
      rank,
      tieBreak,
      team.number,
      team.name,
      team.schedule ? `#${team.schedule.slot_order} ${team.schedule.starts_at}` : null,
      !latest ? "Missing" : latest.late ? "Late override" : "Received",
      latest?.version ?? null,
      latest?.access_checked_at ? "Yes" : "No",
      stats.eligible,
      stats.complete,
      stats.excluded,
      stats.average !== null ? Number(stats.average.toFixed(2)) : null,
      stats.prototypeAverage !== null ? Number(stats.prototypeAverage.toFixed(2)) : null,
      stats.businessValueAverage !== null ? Number(stats.businessValueAverage.toFixed(2)) : null,
      awardsText || null,
      galleryStatus,
    ]);
  }

  return new Response(rows.map((row) => row.map(csvCell).join(",")).join("\r\n"), {
    headers: {
      ...headers,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="finals-deliberation.csv"',
    },
  });
}
