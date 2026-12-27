// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import type { Deliberation, JudgeReview, ParticipantRound1 } from "@/lib/round1/model";
import { summarizeReviews } from "@/lib/round1/model";
import { EVENT_ID, startTeamDatabase, type Student, type TeamDatabase } from "./helpers/team-db";

let db: TeamDatabase;
let organizer: Student;
beforeAll(async () => { db = await startTeamDatabase({ storage: true }); }, 120_000);
afterAll(async () => db?.stop());
beforeEach(async () => {
  await db.reset();
  organizer = await db.student({ role: "organizer", aal: "aal2" });
});

const future = () => new Date(Date.now() + 86400_000).toISOString();
const read = <T>(view: string, user: Student | null = organizer) =>
  db.serviceRpc<T>("round1_read", EVENT_ID, user?.id ?? null, user?.aal ?? "aal1", view);
const mutate = (action: string, input: Record<string, unknown> = {}, user = organizer) =>
  db.serviceRpc("round1_mutate", EVENT_ID, user.id, user.aal, action, input);
const download = (view: string, id: string, user: Student) =>
  db.serviceRpc("round1_download", EVENT_ID, user.id, user.aal, view, id);

async function registeredTeam(name: string) {
  const team = await db.team(["mba", "remote_mba", "weekend_mba", "one_year_masters"], { name });
  await db.rpc(team.captain, "request_registration", team.id);
  await db.rpc(organizer, "organizer_approve_team", team.id);
  return team;
}
async function paper(captain: Student) {
  const id = randomUUID();
  await mutate("submit_paper", { id, pages: 2, anonymity_confirmed: true }, captain);
  return id;
}
async function closeSubmissions() {
  await db.sql("update public.round1_settings set submission_due_at = now() - interval '1 second'");
}

it("denies raw records and RPC impersonation; verifies organizer MFA and append-only audit", async () => {
  const judge = await db.student({ role: "judge" });
  const aal1 = { ...organizer, aal: "aal1" } as const;
  const object = randomUUID();
  await expect(db.sql("select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'round1-submissions'"))
    .resolves.toEqual([{ public: false, file_size_limit: 3145728, allowed_mime_types: ["application/pdf"] }]);
  await db.as(null, "insert into storage.objects values ('round1-submissions', $1)", [object], true);
  const tables = await db.sql<{ relname: string; rls: boolean }>(
    "select relname, relrowsecurity and relforcerowsecurity as rls from pg_class where relkind = 'r' and relname like 'round1_%'");
  expect(tables).toHaveLength(5);
  expect(tables.every((table) => table.rls)).toBe(true);
  for (const user of [null, judge, organizer]) {
    for (const table of tables) {
      await expect(db.as(user, `select * from public.${table.relname}`)).rejects.toThrow(/permission denied/);
    }
    await expect(db.rpc(user, "round1_read", EVENT_ID, organizer.id, "aal2", "organizer")).rejects.toThrow(/permission denied/);
    await expect(db.rpc(user, "round1_download", EVENT_ID, organizer.id, "aal2", "organizer", randomUUID())).rejects.toThrow(/permission denied/);
    await expect(db.rpc(user, "round1_mutate", EVENT_ID, organizer.id, "aal2", "open", {})).rejects.toThrow(/permission denied/);
    await expect(db.as(user, "select name from storage.objects where name = $1", [object])).resolves.toEqual([]);
    await expect(db.as(user, "insert into storage.objects values ('round1-submissions', $1)", [object]))
      .rejects.toThrow(/row-level security/);
  }
  await expect(read("organizer", aal1)).rejects.toThrow(/MFA is required/);
  await expect(mutate("configure", { due: future() }, judge)).rejects.toThrow(/MFA is required/);
  await mutate("configure", { due: future() });
  await expect(db.sql("delete from public.audit_events where action = 'round1.configure'")).rejects.toThrow(/append-only/);
});

it("tracks concurrent replacements, receipts, missing teams, cutoff and reasoned overrides", async () => {
  const team = await registeredTeam("First Team");
  const other = await registeredTeam("Other Team");
  await mutate("configure", { due: future() });
  await expect(paper(team.others[0]!)).rejects.toThrow(/captain/);
  const versions = await Promise.all([paper(team.captain), paper(team.captain)]);
  const status = await read<ParticipantRound1>("participant", team.others[0]!);
  expect(status).toMatchObject({ canSubmit: false, current: { version: 2, late: false, created_at: expect.any(String) } });
  expect(versions).toContain(status.current!.id);
  await expect(mutate("submit_paper", { id: randomUUID(), pages: 2 }, team.captain))
    .rejects.toThrow(/confirm you checked this PDF/i);
  await expect(download("participant", versions.find((id) => id !== status.current!.id)!, team.captain)).resolves.toBeNull();
  await expect(download("participant", status.current!.id, other.captain)).resolves.toBeNull();
  expect(status.history).toEqual([{
    id: versions.find((id) => id !== status.current!.id), version: 1, created_at: expect.any(String), late: false,
  }]);
  await expect(read<ParticipantRound1>("participant", other.captain)).resolves.toMatchObject({ current: null, history: [] });
  await closeSubmissions();
  await expect(paper(team.captain)).rejects.toThrow(/deadline/);
  const late = { id: randomUUID(), pages: 5, team: team.id };
  await expect(mutate("override_paper", late)).rejects.toThrow(/reason/i);
  await mutate("override_paper", { ...late, reason: "Approved manual fallback" });
  await mutate("override_paper", { ...late, id: randomUUID(), reason: "Corrected manual fallback" });
  const participant = await read<ParticipantRound1>("participant", team.captain);
  expect(participant.history.map(({ version, late }) => [version, late])).toEqual([[3, true], [2, false], [1, false]]);
  const result = await read<Deliberation>("organizer");
  expect(result.teams[0]!.versions.map((version) => [version.version, version.late])).toEqual([[4, true], [3, true], [2, false], [1, false]]);
  await expect(download("organizer", versions[0]!, organizer)).resolves.toBe(versions[0]);
  await expect(db.sql("select reason from public.audit_events where action = 'round1.override_paper' order by created_at"))
    .resolves.toEqual([{ reason: "Approved manual fallback" }, { reason: "Corrected manual fallback" }]);
});

it("allows judging to open after a team with an expired assignment withdraws", async () => {
  const team = await registeredTeam("Withdrawn after assignment");
  const judge = await db.student({ role: "judge" });
  await mutate("configure", { due: future() });
  await mutate("rubric", { weights: [25, 25, 25, 15, 10] });
  const submission = await paper(team.captain);
  await closeSubmissions();
  await mutate("check_anonymity", { paper: submission });
  await mutate("assign", { paper: submission, judge: judge.id, due: future() });
  await db.sql("update public.round1_assignments set due_at = now() - interval '1 second'");
  await expect(mutate("open")).rejects.toThrow(/future assignment due dates/);
  await db.rpc(organizer, "organizer_withdraw_team", team.id, "Team withdrew");
  await mutate("open");
  await expect(read<Deliberation>("organizer")).resolves.toMatchObject({
    settings: { opened_at: expect.any(String) },
  });
  await expect(read("judge", judge)).resolves.toEqual([]);
});

it("keeps a withdrawn draft finalist without a paper visible so it can be removed before publication", async () => {
  const team = await registeredTeam("Withdrawn without paper");
  await mutate("configure", { due: future() });
  await mutate("rubric", { weights: [25, 25, 25, 15, 10] });
  await closeSubmissions();
  await mutate("open");
  await mutate("select", { team: team.id });
  await db.rpc(organizer, "organizer_withdraw_team", team.id, "Team withdrew");
  await expect(read<Deliberation>("organizer")).resolves.toMatchObject({
    teams: [{ id: team.id, selected: true, confirmed: false, versions: [] }],
  });
  await expect(mutate("publish", { reason: "Approved list" })).rejects.toThrow(/Remove ineligible teams/);
  await mutate("unselect", { team: team.id });
  await mutate("publish", { reason: "Approved list" });
  await expect(read("finalists", null)).resolves.toEqual([]);
});

it("limits each judge to their own frozen anonymous assignments, notes and scores", async () => {
  const team = await registeredTeam("Private identity");
  const unassigned = await registeredTeam("Unassigned identity");
  const first = await db.student({ role: "judge" });
  const second = await db.student({ role: "judge" });
  const third = await db.student({ role: "judge" });
  await mutate("configure", { due: future() });
  await expect(mutate("rubric", { weights: [10, 10, 10, 10, 10] })).rejects.toThrow(/check constraint/);
  await mutate("rubric", { weights: [25, 25, 25, 15, 10] });
  const archived = await paper(team.captain);
  const current = await paper(team.captain);
  const unseen = await paper(unassigned.captain);
  await closeSubmissions();
  await expect(mutate("assign", { paper: current, judge: first.id, due: future() })).rejects.toThrow(/anonymity/);
  await mutate("check_anonymity", { paper: current });
  await mutate("assign", { paper: current, judge: first.id, due: future() });
  await mutate("assign", { paper: current, judge: second.id, due: future() });
  await mutate("check_anonymity", { paper: unseen });
  await mutate("assign", { paper: unseen, judge: second.id, due: future() });
  await mutate("conflict", { paper: current, judge: third.id, due: future(), reason: "Prior collaboration" });
  await mutate("rubric", { weights: [30, 25, 20, 15, 10] });
  const details = await read<Deliberation>("organizer");
  const firstId = details.teams[0]!.reviews.find((review) => review.judge_id === first.id)!.id;
  const secondId = details.teams[0]!.reviews.find((review) => review.judge_id === second.id)!.id;
  const otherId = details.teams[1]!.reviews[0]!.id;
  await expect(read("judge", first)).resolves.toEqual([]);
  await expect(download("judge", firstId, first)).resolves.toBeNull();
  await mutate("open");
  await expect(mutate("rubric", { weights: [25, 25, 25, 15, 10] })).rejects.toThrow(/locked/);
  await expect(mutate("override_paper", { id: randomUUID(), pages: 5, team: team.id, reason: "Late" })).rejects.toThrow(/frozen/);
  await mutate("submit_review", { id: secondId, scores: [1, 1, 1, 1, 1], notes: "Peer-only notes" }, second);
  const reviews = await read<JudgeReview[]>("judge", first);
  expect(reviews).toEqual([{ id: firstId, number: 1, due_at: expect.any(String), rubric_version: 2,
    weights: [30, 25, 20, 15, 10], scores: null, notes: "", submitted_at: null, closed: false }]);
  await expect(db.as(first, "select * from public.teams")).resolves.toEqual([]);
  await expect(db.as(first, "select * from public.team_memberships")).resolves.toEqual([]);
  await expect(db.as(first, "select * from public.profiles where id = $1", [team.captain.id])).resolves.toEqual([]);
  for (const target of [archived, current, unseen, secondId, otherId]) {
    await expect(download("judge", target, first)).resolves.toBeNull();
  }
  await expect(download("judge", firstId, first)).resolves.toBe(current);
  await expect(read("judge", third)).resolves.toEqual([]);
  await expect(read("judge", team.captain)).resolves.toBeNull();
  await expect(mutate("draft_review", { id: secondId, scores: [5, 5, 5, 5, 5] }, first)).rejects.toThrow(/not found/);

  const draft = { id: firstId, scores: [5, 0, 3, 4, 5], notes: "My draft" };
  await mutate("draft_review", draft, first);
  await expect(mutate("submit_review", draft, first)).rejects.toThrow(/all five/);
  const stats = async () => summarizeReviews((await read<Deliberation>("organizer")).teams[0]!.reviews);
  expect(await stats()).toEqual({ eligible: 2, complete: 1, average: 20 });
  const complete = { ...draft, scores: [5, 4, 3, 4, 5] };
  await mutate("submit_review", complete, first);
  expect(await stats()).toEqual({ eligible: 2, complete: 2, average: 52 });
  await expect(mutate("draft_review", complete, first)).rejects.toThrow(/locked/);
  await mutate("reopen", { id: firstId, due: future(), reason: "Correct entry" });
  expect(await stats()).toEqual({ eligible: 2, complete: 1, average: 20 });
  await mutate("recuse", { id: secondId, reason: "Conflict discovered" }, second);
  expect(await stats()).toEqual({ eligible: 1, complete: 0, average: null });
  await expect(download("judge", secondId, second)).resolves.toBeNull();
  await db.sql("update public.role_assignments set revoked_at = now() where event_id = $1 and user_id = $2", [EVENT_ID, first.id]);
  await expect(download("judge", firstId, first)).resolves.toBeNull();
  expect(await stats()).toEqual({ eligible: 0, complete: 0, average: null });

  await mutate("select", { team: team.id });
  await expect(read("finalists", null)).resolves.toBeNull();
  await expect(read("participant", team.captain)).resolves.toMatchObject({ outcome: null });
  await mutate("publish", { reason: "Committee approved shortlist" });
  await expect(read("finalists", null)).resolves.toEqual([1]);
  await expect(read("participant", team.captain)).resolves.toMatchObject({ outcome: "finalist" });
  await expect(read("participant", unassigned.captain)).resolves.toMatchObject({ outcome: "not_selected" });
  await expect(db.sql("select team_id from public.kickoff_finalists")).resolves.toEqual([{ team_id: team.id }]);
});
