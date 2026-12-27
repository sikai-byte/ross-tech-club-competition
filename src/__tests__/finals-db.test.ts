// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import {
  rankFinalsTeams,
  summarizeFinalsReviews,
  type FinalsDeliberation,
  type JudgeFinalsReview,
  type ParticipantFinals,
  type PublicFinalsGallery,
} from "@/lib/finals/model";
import { EVENT_ID, startTeamDatabase, type Student, type TeamDatabase } from "./helpers/team-db";

let db: TeamDatabase;
let organizer: Student;

beforeAll(async () => {
  db = await startTeamDatabase();
}, 120_000);
afterAll(async () => db?.stop());
beforeEach(async () => {
  await db.reset();
  organizer = await db.student({ role: "organizer", aal: "aal2" });
});

const future = (offsetMs = 86_400_000) => new Date(Date.now() + offsetMs).toISOString();
const read = <T>(view: string, user: Student | null = organizer) =>
  db.serviceRpc<T>("finals_read", EVENT_ID, user?.id ?? null, user?.aal ?? "aal1", view);
const mutate = (action: string, input: Record<string, unknown> = {}, user = organizer) =>
  db.serviceRpc("finals_mutate", EVENT_ID, user.id, user.aal, action, input);

async function finalistTeam(name: string) {
  const team = await db.team(["mba", "remote_mba", "weekend_mba", "one_year_masters"], { name });
  await db.rpc(team.captain, "request_registration", team.id);
  await db.rpc(organizer, "organizer_approve_team", team.id);
  await db.sql("insert into public.kickoff_finalists (team_id) values ($1)", [team.id]);
  return team;
}

async function closeSubmissions() {
  await db.sql("update public.finals_settings set submission_due_at = now() - interval '1 second'");
}

it("enforces deny-by-default RLS, blocks RPC impersonation, requires organizer MFA, and keeps audit append-only", async () => {
  const judge = await db.student({ role: "judge" });
  const aal1 = { ...organizer, aal: "aal1" } as const;
  const tables = await db.sql<{ relname: string; rls: boolean }>(
    "select relname, relrowsecurity and relforcerowsecurity as rls from pg_class where relkind = 'r' and relname like 'finals_%'"
  );
  expect(tables).toHaveLength(7);
  expect(tables.every((table) => table.rls)).toBe(true);

  for (const user of [null, judge, organizer]) {
    for (const table of tables) {
      await expect(db.as(user, `select * from public.${table.relname}`)).rejects.toThrow(/permission denied/);
    }
    await expect(db.rpc(user, "finals_read", EVENT_ID, organizer.id, "aal2", "organizer")).rejects.toThrow(
      /permission denied/
    );
    await expect(db.rpc(user, "finals_mutate", EVENT_ID, organizer.id, "aal2", "open", {})).rejects.toThrow(
      /permission denied/
    );
  }

  await expect(read("organizer", aal1)).rejects.toThrow(/MFA is required/);
  await expect(mutate("configure", { due: future(), live_demo_requested: false }, judge)).rejects.toThrow(
    /MFA is required/
  );
  await mutate("configure", { due: future(), live_demo_requested: false });
  await expect(db.sql("delete from public.audit_events where action = 'finals.configure'")).rejects.toThrow(
    /append-only/
  );
});

it("enforces finalist captain link submissions, URL constraints, versioning, cutoff, and reasoned late overrides", async () => {
  const team = await finalistTeam("Alpha Finalists");
  const nonFinalist = await db.team(["mba", "mba", "mba", "mba"], { name: "Non Finalist" });
  await db.rpc(nonFinalist.captain, "request_registration", nonFinalist.id);
  await db.rpc(organizer, "organizer_approve_team", nonFinalist.id);

  await mutate("configure", { due: future(), live_demo_requested: true });

  const baseLinks = {
    repo_url: "https://github.com/ross-tech-club/team-alpha",
    walkthrough_url: "https://www.loom.com/share/alpha-walkthrough",
    live_demo_url: "https://alpha-demo.example.com",
    demo_instructions: "Use demo account guest@example.com",
    private_repo_confirmed: true,
  };

  await expect(mutate("submit_links", baseLinks, nonFinalist.captain)).rejects.toThrow(/finalist team captain/i);
  await expect(mutate("submit_links", baseLinks, team.others[0]!)).rejects.toThrow(/finalist team captain/i);
  await expect(
    mutate("submit_links", { ...baseLinks, private_repo_confirmed: false }, team.captain)
  ).rejects.toThrow(/private/i);
  await expect(
    mutate("submit_links", { ...baseLinks, live_demo_url: null }, team.captain)
  ).rejects.toThrow(/live demo URL is required/i);
  await expect(
    mutate("submit_links", { ...baseLinks, repo_url: "http://github.com/ross-tech-club/team-alpha" }, team.captain)
  ).rejects.toThrow(/check constraint/i);
  await expect(
    mutate("submit_links", { ...baseLinks, walkthrough_url: "javascript:alert(1)" }, team.captain)
  ).rejects.toThrow(/check constraint/i);

  await Promise.all([
    mutate("submit_links", baseLinks, team.captain),
    mutate("submit_links", { ...baseLinks, walkthrough_url: "https://www.loom.com/share/alpha-v2" }, team.captain),
  ]);

  const participant = await read<ParticipantFinals>("participant", team.others[0]!);
  expect(participant).toMatchObject({
    isFinalist: true,
    canSubmit: false,
    current: { version: 2, late: false },
  });
  expect(participant.history).toHaveLength(1);
  expect(participant.history[0]!.version).toBe(1);

  await closeSubmissions();
  await expect(mutate("submit_links", baseLinks, team.captain)).rejects.toThrow(/deadline/i);
  await expect(mutate("override_links", { ...baseLinks, team: team.id })).rejects.toThrow(/reason/i);
  await mutate("override_links", {
    ...baseLinks,
    team: team.id,
    walkthrough_url: "https://www.loom.com/share/alpha-late",
    reason: "Approved late walkthrough re-encode",
  });

  const deliberation = await read<FinalsDeliberation>("organizer");
  expect(deliberation.teams[0]!.versions.map((v) => [v.version, v.late])).toEqual([
    [3, true],
    [2, false],
    [1, false],
  ]);
});

it("enforces access checks, judge isolation, independent scoring, tie-breaks, awards, and consented/approved gallery", async () => {
  const teamA = await finalistTeam("Team A");
  const teamB = await finalistTeam("Team B");
  const teamC = await finalistTeam("Team C");
  const judge1 = await db.student({ role: "judge" });
  const judge2 = await db.student({ role: "judge" });
  const judge3 = await db.student({ role: "judge" });

  await mutate("configure", { due: future(), live_demo_requested: false });
  await mutate("rubric", { weights: [30, 25, 15, 15, 15] });

  for (const [team, slug] of [
    [teamA, "team-a"],
    [teamB, "team-b"],
    [teamC, "team-c"],
  ] as const) {
    await mutate(
      "submit_links",
      {
        repo_url: `https://github.com/ross-tech-club/${slug}`,
        walkthrough_url: `https://www.loom.com/share/${slug}`,
        live_demo_url: `https://${slug}.example.com`,
        demo_instructions: `Steps for ${slug}`,
        private_repo_confirmed: true,
      },
      team.captain
    );
  }

  await mutate("schedule", {
    team: teamA.id,
    slot_order: 1,
    starts_at: "2027-02-19T09:00:00-05:00",
    ends_at: "2027-02-19T09:15:00-05:00",
    room: "Ross R1210",
    notes: "Arrive 10 min early",
  });

  await closeSubmissions();
  const beforeAssign = await read<FinalsDeliberation>("organizer");
  const subA = beforeAssign.teams.find((t) => t.id === teamA.id)!.versions[0]!.id;
  const subB = beforeAssign.teams.find((t) => t.id === teamB.id)!.versions[0]!.id;
  const subC = beforeAssign.teams.find((t) => t.id === teamC.id)!.versions[0]!.id;

  // Must check access scopes before assigning judges
  await expect(mutate("assign", { submission: subA, judge: judge1.id, due: future() })).rejects.toThrow(
    /accessibility/i
  );
  await mutate("check_access", { submission: subA, access_notes: "Private org repo verified" });
  await mutate("check_access", { submission: subB, access_notes: "Private org repo verified" });
  await mutate("check_access", { submission: subC, access_notes: "Private org repo verified" });

  // Assign judges and record a conflict
  await mutate("assign", { submission: subA, judge: judge1.id, due: future() });
  await mutate("assign", { submission: subA, judge: judge2.id, due: future() });
  await mutate("conflict", { submission: subA, judge: judge3.id, due: future(), reason: "Advised team member" });
  await mutate("assign", { submission: subB, judge: judge1.id, due: future() });
  await mutate("assign", { submission: subC, judge: judge1.id, due: future() });

  await mutate("open");
  // Rubric locked after opening
  await expect(mutate("rubric", { weights: [20, 20, 20, 20, 20] })).rejects.toThrow(/locked/i);

  // Judge isolation: judge3 sees nothing (conflict), judge2 sees only teamA
  await expect(read<JudgeFinalsReview[]>("judge", judge3)).resolves.toEqual([]);
  const j2Reviews = await read<JudgeFinalsReview[]>("judge", judge2);
  expect(j2Reviews).toHaveLength(1);
  expect(j2Reviews[0]!.name).toBe("Team A");
  expect(j2Reviews[0]!.schedule?.room).toBe("Ross R1210");

  // Judge2 recuses from Team A
  await mutate("recuse", { id: j2Reviews[0]!.id, reason: "Recognized former colleague" }, judge2);
  await expect(read<JudgeFinalsReview[]>("judge", judge2)).resolves.toEqual([]);

  // Judge1 scores Team A, Team B, and Team C to test tie-breaking:
  // Weights: [30, 25, 15, 15, 15]
  // Team A: [5, 4, 4, 4, 4] -> (150+100+60+60+60)/5 = 430/5 = 86.0 (proto=5, bv=4)
  // Team B: [4, 5, 5, 4, 4] -> (120+125+75+60+60)/5 = 440/5 = 88.0 -> let's make Team B also 86.0:
  // Wait: [4, 5, 4, 5, 3] -> (120+125+60+75+45)/5 = 425/5 = 85.0.
  // Let's make Team A & Team B tie at 82.0:
  // Team A: [5, 3, 4, 4, 4] -> (150+75+60+60+60)/5 = 405/5 = 81.0 (proto=5)
  // Team B: [4, 5, 4, 4, 3] -> (120+125+60+60+45)/5 = 410/5 = 82.0
  // Even simpler: weights [30, 25, 15, 15, 15]:
  // Team A: [4, 4, 4, 4, 4] -> 80.0 (proto=4, bv=4)
  // Team B: [5, 4, 3, 3, 4] -> (150+100+45+45+60)/5 = 400/5 = 80.0 (proto=5, bv=4) -> beats Team A on Working prototype!
  // Team C: [4, 4, 4, 4, 4] -> 80.0 (proto=4, bv=4) -> exact tie with Team A (tied_deliberation)!
  const j1Reviews = await read<JudgeFinalsReview[]>("judge", judge1);
  const revA = j1Reviews.find((r) => r.name === "Team A")!;
  const revB = j1Reviews.find((r) => r.name === "Team B")!;
  const revC = j1Reviews.find((r) => r.name === "Team C")!;

  await mutate("submit_review", { id: revA.id, scores: [4, 4, 4, 4, 4], notes: "Confidential A" }, judge1);
  await mutate("submit_review", { id: revB.id, scores: [5, 4, 3, 3, 4], notes: "Confidential B" }, judge1);
  await mutate("submit_review", { id: revC.id, scores: [4, 4, 4, 4, 4], notes: "Confidential C" }, judge1);

  const afterScoring = await read<FinalsDeliberation>("organizer");
  const ranked = rankFinalsTeams(afterScoring.teams);
  expect(ranked.map((r) => [r.team.name, r.rank, r.tieBreak])).toEqual([
    ["Team B", 1, "broken_by_prototype"],
    ["Team A", 2, "tied_deliberation"],
    ["Team C", 2, "tied_deliberation"],
  ]);
  const summaryA = summarizeFinalsReviews(afterScoring.teams.find((t) => t.id === teamA.id)!.reviews);
  expect(summaryA).toMatchObject({ eligible: 1, complete: 1, excluded: 2, average: 80 });

  // Awards: main ranking separated from special award
  await mutate("save_award", {
    team: teamB.id,
    category: "main",
    rank_order: 1,
    label: "1st Place",
    cash_amount_cents: 250000,
    sponsor_confirmed: true,
    notes: "Unanimous",
  });
  await mutate("save_award", {
    team: teamA.id,
    category: "special",
    rank_order: 1,
    label: "Best Use of Devin",
    cash_amount_cents: 100000,
    sponsor_confirmed: false,
    notes: "Pending Cognition confirmation",
  });

  // Public gallery returns null before publication
  await expect(read<PublicFinalsGallery | null>("gallery", null)).resolves.toBeNull();

  // Organizer cannot approve gallery without team consent
  await expect(
    mutate("approve_gallery", { team: teamB.id, reason: "Approved" })
  ).rejects.toThrow(/consent is required/i);

  // Team B consents (walkthrough only, no live demo)
  await mutate(
    "update_consent",
    {
      consent: true,
      public_title: "Meridian Pulse",
      public_summary: "AI relationship intelligence copilot.",
      share_walkthrough: true,
      share_live_demo: false,
    },
    teamB.captain
  );
  await mutate("approve_gallery", { team: teamB.id, reason: "Reviewed demo video and copy" });

  // Team A consents, but organizer does NOT approve yet
  await mutate(
    "update_consent",
    {
      consent: true,
      public_title: "Unapproved Draft",
      public_summary: "Should not appear publicly.",
      share_walkthrough: true,
      share_live_demo: true,
    },
    teamA.captain
  );

  // Publish results and gallery
  await mutate("publish_results", { reason: "Committee approved final winners" });
  await mutate("publish_gallery", { publish: true, reason: "Published approved finalist gallery" });

  const pub = await read<PublicFinalsGallery>("gallery", null);
  expect(pub.awards).toHaveLength(2);
  expect(pub.awards[0]).toMatchObject({ category: "main", label: "1st Place", cash_amount_cents: 250000 });
  expect(pub.awards[1]).toMatchObject({ category: "special", label: "Best Use of Devin", sponsor_confirmed: false });
  expect(pub.entries).toHaveLength(1);
  expect(pub.entries[0]).toEqual({
    team_number: expect.any(Number),
    team_name: "Team B",
    public_title: "Meridian Pulse",
    public_summary: "AI relationship intelligence copilot.",
    walkthrough_url: "https://www.loom.com/share/team-b",
    live_demo_url: null,
  });

  // Never expose private repo URLs or confidential judge notes/scores in public gallery
  const serialized = JSON.stringify(pub);
  expect(serialized).not.toContain("github.com");
  expect(serialized).not.toContain("Confidential");
  expect(serialized).not.toContain("scores");
  expect(serialized).not.toContain("judge");

  // Updating team consent clears prior organizer approval so edits cannot bypass review
  await mutate(
    "update_consent",
    {
      consent: true,
      public_title: "Meridian Pulse Edited",
      public_summary: "Updated copy.",
      share_walkthrough: true,
      share_live_demo: true,
    },
    teamB.captain
  );
  const pubAfterEdit = await read<PublicFinalsGallery>("gallery", null);
  expect(pubAfterEdit.entries).toEqual([]);
});
