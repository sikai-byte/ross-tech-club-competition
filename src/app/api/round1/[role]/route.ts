import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ROUND1_BUCKET, ROUND1_MAX_BYTES, summarizeReviews, type Deliberation, type ParticipantRound1 } from "@/lib/round1/model";
import { inspectPaper } from "@/lib/round1/pdf";
import { round1Access } from "@/lib/round1/server";

const roles = z.enum(["participant", "judge", "organizer"]);
const id = z.string().uuid();
const due = z.string().datetime({ offset: true });
const reason = z.string().trim().min(1).max(2000);
const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
const schemas = {
  configure: z.object({ due }),
  rubric: z.object({ weights: z.array(z.number().int().min(1).max(100)).length(5).refine(
    (weights) => weights.reduce((sum, weight) => sum + weight, 0) === 100, "Weights must sum to 100."
  ) }),
  check_anonymity: z.object({ paper: id }),
  assign: z.object({ paper: id, judge: id, due }),
  conflict: z.object({ paper: id, judge: id, due, reason }),
  open: z.object({}),
  draft_review: z.object({ id, scores: z.array(z.number().int().min(0).max(5)).length(5), notes: z.string().max(4000) }),
  submit_review: z.object({ id, scores: z.array(z.number().int().min(1).max(5)).length(5), notes: z.string().max(4000) }),
  recuse: z.object({ id, reason }),
  reopen: z.object({ id, due, reason }),
  reschedule: z.object({ id, due, reason }),
  exclude: z.object({ id, reason }),
  select: z.object({ team: id }),
  unselect: z.object({ team: id }),
  publish: z.object({ reason }),
};
const actions = {
  participant: ["submit_paper"],
  judge: ["draft_review", "submit_review", "recuse"],
  organizer: ["override_paper", "configure", "rubric", "check_anonymity", "assign", "conflict", "open",
    "reopen", "reschedule", "exclude", "select", "unselect", "publish"],
};
type Context = { params: Promise<{ role: string }> };

function failure(status: number, error = status === 404 ? "Not found." : "Round 1 access is unavailable.") {
  return NextResponse.json({ error }, { status, headers });
}

export async function POST(request: Request, { params }: Context) {
  const role = roles.safeParse((await params).role);
  if (!role.success) return failure(404);
  const access = await round1Access(role.data);
  if (!access.ok) return failure(access.status);
  if (request.headers.get("origin") !== new URL(request.url).origin) return failure(403);
  const { db, scope } = access;
  const length = request.headers.get("content-length");
  if (!length || !/^\d+$/.test(length)) return failure(411, "A valid Content-Length is required.");
  if (Number(length) > ROUND1_MAX_BYTES + 64 * 1024) return failure(413, "This upload exceeds 3 MiB.");
  if (role.data === "participant") {
    const { data, error } = await db.rpc("round1_read", { ...scope, p_view: role.data });
    if (error) return failure(503);
    if (!(data as ParticipantRound1 | null)?.canSubmit) {
      return failure(403, "Only the captain of a registered team can submit before the deadline.");
    }
  }
  const form = await request.formData().catch(() => null);
  const action = form?.get("action");
  if (!form || typeof action !== "string" || !actions[role.data].includes(action)) return failure(400, "Invalid action.");

  if (action === "submit_paper" || action === "override_paper") {
    if (action === "submit_paper" && form.get("anonymity_confirmed") !== "yes") {
      return failure(400, "Confirm you checked this PDF for identifying information.");
    }
    const input = z.object({ team: id, reason }).safeParse({ team: form.get("team"), reason: form.get("reason") });
    if (action === "override_paper" && !input.success) return failure(400, "Choose a team and enter an override reason.");
    const paper = await inspectPaper(form.get("file"));
    if (!paper) return failure(400, "Upload a readable PDF with one to five pages (maximum 3 MiB).");
    const receipt = randomUUID();
    const bucket = db.storage.from(ROUND1_BUCKET);
    const { error: uploadError } = await bucket.upload(receipt, await paper.file.arrayBuffer(), { contentType: "application/pdf", upsert: false });
    if (uploadError) return failure(503, "File storage is unavailable. Try again.");
    const { error } = await db.rpc("round1_mutate", {
      ...scope, p_action: action, p_input: { id: receipt, pages: paper.pages,
        ...(action === "submit_paper" ? { anonymity_confirmed: true } : {}),
        ...(action === "override_paper" && input.success ? input.data : {}) },
    });
    if (error) {
      // Only discard on a definitive database rejection; a transport failure may have committed.
      if (/^[0-9A-Z]{5}$/.test(error.code)) await bucket.remove([receipt]);
      return failure(error.code === "P0001" ? 409 : 503, error.code === "P0001" ? error.message : "Could not confirm this upload. Check your current receipt before retrying.");
    }
  } else {
    const schema = schemas[action as keyof typeof schemas];
    const input = schema.safeParse({
      ...Object.fromEntries(form),
      weights: form.getAll("weight").map(Number),
      scores: form.getAll("score").map(Number),
    });
    if (!input.success) return failure(400, input.error.issues[0]?.message ?? "Check the form values.");
    const { error } = await db.rpc("round1_mutate", { ...scope, p_action: action, p_input: input.data });
    if (error) return failure(error.code === "P0001" || error.code === "23505" ? 409 : 503,
      error.code === "P0001" ? error.message : error.code === "23505" ? "This judge already has an entry for this paper." : "Could not save this change.");
  }
  return NextResponse.json({ ok: true }, { headers });
}

function csvCell(value: string | number | null) {
  const text = String(value ?? "");
  return '"' + (/^[\s]*[=+\-@\t\r]/.test(text) ? "'" + text : text).replaceAll('"', '""') + '"';
}

export async function GET(request: Request, { params }: Context) {
  const role = roles.safeParse((await params).role);
  if (!role.success) return failure(404);
  const access = await round1Access(role.data);
  if (!access.ok) return failure(access.status);
  const { db, scope } = access;
  const query = new URL(request.url).searchParams;
  if (role.data === "organizer" && query.has("export")) {
    const { data, error } = await db.rpc("round1_read", { ...scope, p_view: role.data });
    if (error || !data) return failure(503);
    const { error: auditError } = await db.rpc("round1_audit_export", scope);
    if (auditError) return failure(503);
    const rows: (string | number | null)[][] = [
      ["Team number", "Team name", "Submission status", "Submission version", "Receipt", "Received at",
        "Eligible reviews", "Completed reviews", "Average", "Approval status", "Finalist"],
    ];
    const deliberation = data as Deliberation;
    for (const team of deliberation.teams) {
      const paper = team.versions[0];
      const stats = summarizeReviews(team.reviews);
      rows.push([team.number, team.name, !paper ? "Missing" : paper.late ? "Late" : "Received",
        paper?.version ?? null, paper?.id ?? null, paper?.created_at ?? null, stats.eligible, stats.complete,
        stats.average, deliberation.settings?.published_at ? "Published" : "Draft", team.selected ? "Yes" : "No"]);
    }
    return new Response(rows.map((row) => row.map(csvCell).join(",")).join("\r\n"), {
      headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="round1-deliberation.csv"' },
    });
  }
  const target = id.safeParse(query.get("id"));
  if (!target.success) return failure(404);
  const { data: path, error } = await db.rpc("round1_download", { ...scope, p_view: role.data, p_id: target.data });
  if (error || !path) return failure(404);
  const { data, error: signError } = await db.storage.from(ROUND1_BUCKET)
    .createSignedUrl(path, 60, { download: "round1-white-paper.pdf" });
  if (signError || !data) return failure(503);
  return NextResponse.redirect(data.signedUrl, { status: 303, headers });
}
