// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createSyntheticMember } from "@/lib/dev/synthetic-fixtures";
import { evaluateTeamRegistrationEligibility } from "@/lib/domain/eligibility";
import type { ProgramCategory } from "@/lib/domain/types";
import { getParticipantStatus } from "@/lib/teams/status";
import type { TeamDirectory, TeamWorkspace } from "@/lib/teams/types";
import { EVENT_ID, startTeamDatabase, type Student, type TeamDatabase } from "./helpers/team-db";

const FOUR_MBAS: ProgramCategory[] = ["mba", "mba", "mba", "mba"];
const SIZE = /exactly 4 accepted members/;
const AGREEMENT = /accept the approved participation agreement/;
const COMPOSITION = /at least 2 MBA/;
const CAPACITY = /capacity has been reached/;
const CUTOFF = /deadline has passed/;
const ONE_TEAM = /more than one team/;

let db: TeamDatabase;

beforeAll(async () => {
  db = await startTeamDatabase();
}, 120_000);
afterAll(async () => {
  await db?.stop();
});
beforeEach(async () => {
  await db.reset();
});

const organizer = () => db.student({ role: "organizer", aal: "aal2" });
const workspace = (user: Student) => db.rpc<TeamWorkspace>(user, "get_team_workspace", EVENT_ID);
const directory = (user: Student) => db.rpc<TeamDirectory>(user, "get_team_directory", EVENT_ID);
const statusOf = async (user: Student) => getParticipantStatus(await workspace(user)).label;
const setEvent = (assignment: string) => db.sql(`update public.events set ${assignment}`);
const closeRegistration = () => setEvent("registration_close_at = now() - interval '1 second'");

async function registerTeam(programs: ProgramCategory[] = FOUR_MBAS) {
  const team = await db.team(programs);
  await db.rpc(team.captain, "request_registration", team.id);
  const reviewer = await organizer();
  const number = await db.rpc<number>(reviewer, "organizer_approve_team", team.id);
  return { ...team, reviewer, number };
}

describe("P0.3 acceptance: eligibility and composition", () => {
  it.each([
    ["4 MBAs", FOUR_MBAS],
    ["2 MBAs and 2 one-year master's", ["mba", "mba", "one_year_masters", "one_year_masters"]],
    ["Remote MBA, Weekend MBA and 2 one-year master's", ["remote_mba", "weekend_mba", "one_year_masters", "one_year_masters"]],
  ] as [string, ProgramCategory[]][])("registers a valid team of %s", async (_, programs) => {
    const team = await db.team(programs);
    expect(await db.rpc(team.captain, "request_registration", team.id)).toBe("pending_review");
    expect(await db.teamRow(team.id)).toMatchObject({
      status: "pending_review",
      team_number: null,
    });
    expect(await statusOf(team.captain)).toBe("Pending review");

    await db.rpc(await organizer(), "organizer_approve_team", team.id);

    expect(await db.teamRow(team.id)).toMatchObject({ status: "registered", team_number: 1 });
    expect(await statusOf(team.captain)).toBe("Registered");
  });

  it.each([
    ["1 MBA and 3 one-year master's", ["mba", ...Array(3).fill("one_year_masters")], COMPOSITION],
    ["1 Weekend MBA and 3 one-year master's", ["weekend_mba", ...Array(3).fill("one_year_masters")], COMPOSITION],
    ["3 people", ["mba", "mba", "mba"], SIZE],
    ["an undeclared program", ["mba", "mba", "mba", null], /declare their degree program/],
    ["an unreviewed program", ["mba", "mba", "mba", "other_needs_review"], /organizer eligibility/],
  ] as [string, (ProgramCategory | null)[], RegExp][])(
    "refuses a team with %s",
    async (_, programs, message) => {
      const team = await db.team(programs);
      await expect(db.rpc(team.captain, "request_registration", team.id)).rejects.toThrow(message);
      expect(await db.teamRow(team.id)).toMatchObject({ status: "forming", team_number: null });
    }
  );

  it("never lets a participant self-finalize, by function call or direct table writes", async () => {
    const team = await db.team(["mba", "one_year_masters", "one_year_masters", "one_year_masters"]);
    const { captain, id } = team;

    await expect(db.rpc(captain, "organizer_approve_team", id)).rejects.toThrow(/Organizer access/);
    await expect(db.rpc(captain, "organizer_override_registration", id, "me")).rejects.toThrow(
      /Organizer access/
    );
    await expect(db.rpc(captain, "tr_register", id)).rejects.toThrow(/permission denied/);
    await expect(
      db.as(captain, "update public.teams set status = 'registered' where id = $1", [id])
    ).rejects.toThrow(/Captains may only update/);
    await expect(
      db.as(captain, "update public.teams set team_number = 7 where id = $1", [id])
    ).rejects.toThrow(/Captains may only update/);
    await expect(
      db.as(
        captain,
        `insert into public.team_memberships (event_id, team_id, user_id)
         values ($1, $2, $3)`,
        [EVENT_ID, id, captain.id]
      )
    ).rejects.toThrow(/row-level security|maximum of 4/);
    expect(await db.teamRow(id)).toMatchObject({ status: "forming", team_number: null });
  });

  it("blocks a registered status without four accepted members, even for direct admin writes", async () => {
    const team = await db.team(["mba", "mba", "mba"]);
    await expect(
      db.sql("update public.teams set status = 'registered', team_number = 1 where id = $1", [
        team.id,
      ])
    ).rejects.toThrow(/exactly 4 accepted members/);
  });

  it("agrees with the TypeScript eligibility helper for every program mix", async () => {
    const mbaTracks = ["mba", "remote_mba", "weekend_mba"] as const;
    for (let size = 3; size <= 4; size++) {
      for (let mbas = 0; mbas <= size; mbas++) {
        await db.reset();
        const programs = Array.from({ length: size }, (_, i) =>
          i < mbas ? mbaTracks[i % mbaTracks.length]! : "one_year_masters" as const
        );
        const team = await db.team(programs);
        const expected = evaluateTeamRegistrationEligibility({
          members: programs.map((programCategory) => createSyntheticMember({ programCategory })),
          registrationEnabled: true,
          registrationCloseAt: null,
          maxRegisteredParticipants: null,
          currentRegisteredParticipants: 0,
        });
        expect((await workspace(team.captain)).team!.blockers).toEqual(expected.reasons);
      }
    }
  });
});

describe("P0.3 acceptance: consent", () => {
  it("shows Awaiting agreement and refuses registration until all four consent", async () => {
    const team = await db.team(FOUR_MBAS, { agreed: [true, true, true, false] });
    expect(await statusOf(team.captain)).toBe("Awaiting agreement");
    await expect(db.rpc(team.captain, "request_registration", team.id)).rejects.toThrow(AGREEMENT);

    await db.accept(team.members[3]!);

    expect(await db.rpc(team.captain, "request_registration", team.id)).toBe("pending_review");
  });

  it("lets teams form but not register while no binding agreement is approved", async () => {
    await db.sql("delete from public.agreements");
    await db.sql(
      `insert into public.agreements (event_id, version, title, body_markdown)
       values ($1, '0.1-draft', 'Draft', 'Terms')`,
      [EVENT_ID]
    );
    const team = await db.team(FOUR_MBAS, { agreed: [false, false, false, false] });
    const reviewer = await organizer();

    expect((await workspace(team.captain)).registration.agreementPublished).toBe(false);
    await expect(db.rpc(team.captain, "request_registration", team.id)).rejects.toThrow(AGREEMENT);
    await expect(
      db.rpc(reviewer, "organizer_override_registration", team.id, "no agreement yet")
    ).rejects.toThrow(AGREEMENT);
  });

  it("adds nobody to a team without their own acceptance", async () => {
    const captain = await db.student();
    const invitee = await db.student();
    const teamId = await db.rpc<string>(captain, "create_team", EVENT_ID, "Consent");
    const invitation = await db.invite(captain, teamId, invitee);

    expect((await db.teamRow(teamId)).size).toBe(1);
    await expect(db.rpc(captain, "respond_to_invitation", invitation, true)).rejects.toThrow(
      /not addressed to you/
    );
  });
});

describe("P0.3 acceptance: one team per person and four seats", () => {
  it("rejects duplicate membership through create, invite or join", async () => {
    const first = await db.team(["mba", "mba"]);
    const second = await db.team(["mba"], { name: "Second" });
    const member = first.others[0]!;
    await db.rpc(second.captain, "update_team_listing", second.id, "Second", true, "", "");

    await expect(db.rpc(member, "create_team", EVENT_ID, "Another")).rejects.toThrow(ONE_TEAM);
    const invitation = await db.invite(second.captain, second.id, member);
    await expect(db.rpc(member, "respond_to_invitation", invitation, true)).rejects.toThrow(
      ONE_TEAM
    );
    await expect(db.rpc(member, "request_to_join", second.id)).rejects.toThrow(ONE_TEAM);
    expect((await db.teamRow(second.id)).size).toBe(1);
  });

  it("keeps one membership when two invitations are accepted at the same moment", async () => {
    const a = await db.student();
    const b = await db.student();
    const invitee = await db.student();
    const invitations = [];
    for (const captain of [a, b]) {
      const teamId = await db.rpc<string>(captain, "create_team", EVENT_ID, "Race");
      invitations.push(await db.invite(captain, teamId, invitee));
    }

    const results = await Promise.allSettled(
      invitations.map((id) => db.rpc(invitee, "respond_to_invitation", id, true))
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rows = await db.sql(
      "select 1 from public.team_memberships where user_id = $1 and status = 'accepted'",
      [invitee.id]
    );
    expect(rows).toHaveLength(1);
  });

  it("admits only one of several simultaneous joins for the last seat", async () => {
    const team = await db.team(["mba", "mba", "mba"]);
    const applicants: { student: Student; invitation: string }[] = [];
    for (let i = 0; i < 5; i++) {
      const student = await db.student();
      applicants.push({
        student,
        invitation: await db.invite(team.captain, team.id, student),
      });
    }

    const results = await Promise.allSettled(
      applicants.map((a) => db.rpc(a.student, "respond_to_invitation", a.invitation, true))
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const result of results) {
      if (result.status === "rejected") expect(result.reason.message).toMatch(/already full/);
    }
    expect((await db.teamRow(team.id)).size).toBe(4);
  });

  it("refuses a fifth member and new invitations on a full team", async () => {
    const team = await db.team(FOUR_MBAS);
    const fifth = await db.student();

    await expect(db.invite(team.captain, team.id, fifth)).rejects.toThrow(/already full/);
    await expect(
      db.sql(
        "insert into public.team_memberships (event_id, team_id, user_id) values ($1, $2, $3)",
        [EVENT_ID, team.id, fifth.id]
      )
    ).rejects.toThrow(/maximum of 4/);
  });

  it("does not reserve seats for pending invitations, and expires them", async () => {
    const team = await db.team(["mba", "mba", "mba"]);
    const slow = await db.student();
    const fast = await db.student();
    const stale = await db.invite(team.captain, team.id, slow);
    await db.sql(
      `update public.team_invitations set created_at = now() - interval '8 days',
         expires_at = now() - interval '1 day' where id = $1`,
      [stale]
    );

    await expect(db.rpc(slow, "respond_to_invitation", stale, true)).rejects.toThrow(
      /no longer pending/
    );
    expect((await workspace(slow)).invitations).toEqual([]);
    const fresh = await db.invite(team.captain, team.id, slow);
    await db.rpc(fast, "respond_to_invitation", await db.invite(team.captain, team.id, fast), true);
    await expect(db.rpc(slow, "respond_to_invitation", fresh, true)).rejects.toThrow(
      /already full/
    );
  });
});

describe("P0.3 acceptance: decline, leave, remove and withdraw", () => {
  it("records a declined invitation and a declined join request without adding anyone", async () => {
    const captain = await db.student();
    const invitee = await db.student();
    const applicant = await db.student();
    const teamId = await db.rpc<string>(captain, "create_team", EVENT_ID, "Open");
    await db.rpc(captain, "update_team_listing", teamId, "Open", true, "Design", "Fintech");

    await db.rpc(invitee, "respond_to_invitation", await db.invite(captain, teamId, invitee), false);
    await db.rpc(applicant, "request_to_join", teamId);
    const request = (await workspace(captain)).team!.pending[0]!;
    await db.rpc(captain, "respond_to_invitation", request.id, false);

    expect((await db.teamRow(teamId)).size).toBe(1);
    const statuses = await db.sql<{ status: string }>("select status from public.team_invitations");
    expect(statuses.map((r) => r.status)).toEqual(["declined", "declined"]);
  });

  it("lets a captain accept a join request and revokes the applicant's other requests", async () => {
    const applicant = await db.student();
    const teams = [];
    for (const name of ["A", "B"]) {
      const captain = await db.student();
      const id = await db.rpc<string>(captain, "create_team", EVENT_ID, name);
      await db.rpc(captain, "update_team_listing", id, name, true, "", "");
      await db.rpc(applicant, "request_to_join", id);
      teams.push({ id, captain });
    }
    const request = (await workspace(teams[0]!.captain)).team!.pending[0]!;

    await db.rpc(teams[0]!.captain, "respond_to_invitation", request.id, true);

    expect((await db.teamRow(teams[0]!.id)).size).toBe(2);
    expect((await workspace(teams[1]!.captain)).team!.pending).toEqual([]);
  });

  it("requires a captain to transfer before leaving, and supports removal", async () => {
    const team = await db.team(["mba", "mba", "mba"]);
    const [second, third] = team.others as [Student, Student];

    await expect(db.rpc(team.captain, "leave_team", team.id)).rejects.toThrow(/Transfer captaincy/);
    await expect(db.rpc(second, "remove_member", team.id, third.id)).rejects.toThrow(
      /Only the team captain/
    );
    await db.rpc(team.captain, "transfer_captaincy", team.id, second.id);
    await db.rpc(team.captain, "leave_team", team.id);
    await db.rpc(second, "remove_member", team.id, third.id);

    expect((await db.teamRow(team.id)).size).toBe(1);
    expect((await workspace(second)).team!.isCaptain).toBe(true);
    await db.rpc(second, "leave_team", team.id);
    expect(await db.teamRow(team.id)).toMatchObject({ status: "withdrawn", size: 0 });
  });

  it("withdraws a non-final team and frees its members", async () => {
    const team = await db.team(FOUR_MBAS);
    await db.rpc(team.captain, "request_registration", team.id);
    await expect(db.rpc(team.others[0]!, "leave_team", team.id)).rejects.toThrow(/forming team/);

    await db.rpc(team.captain, "withdraw_team", team.id);

    expect(await db.teamRow(team.id)).toMatchObject({ status: "withdrawn", size: 0 });
    expect(await statusOf(team.others[0]!)).toBe("Find a team");
    await db.rpc(team.others[0]!, "create_team", EVENT_ID, "Fresh start");
  });

  it("keeps registered and locked teams final for participants", async () => {
    const team = await registerTeam();
    const member = team.others[0]!;

    await expect(db.rpc(member, "leave_team", team.id)).rejects.toThrow(/forming team/);
    await expect(db.rpc(team.captain, "remove_member", team.id, member.id)).rejects.toThrow(
      /before registration is finalized/
    );
    await expect(db.rpc(team.captain, "withdraw_team", team.id)).rejects.toThrow(/organizers/);
    await db.rpc(team.reviewer, "organizer_lock_team", team.id, "kickoff");
    await expect(
      db.rpc(team.captain, "transfer_captaincy", team.id, member.id)
    ).rejects.toThrow(/Contact the organizers/);
    await db.rpc(team.reviewer, "organizer_set_captain", team.id, member.id, "captain on leave");
    expect((await workspace(member)).team!.isCaptain).toBe(true);
  });
});

describe("P0.3 acceptance: capacity", () => {
  it("counts registered people, not sign-ups, and refuses a team over the cap", async () => {
    await setEvent("max_registered_participants = 4");
    const first = await db.team(FOUR_MBAS);
    const second = await db.team(FOUR_MBAS, { name: "Second" });
    expect((await workspace(second.captain)).registration.full).toBe(false);
    await db.rpc(first.captain, "request_registration", first.id);
    await db.rpc(await organizer(), "organizer_approve_team", first.id);

    expect((await workspace(second.captain)).registration.full).toBe(true);
    await expect(db.rpc(second.captain, "request_registration", second.id)).rejects.toThrow(
      CAPACITY
    );
  });

  it("waitlists when enabled and re-checks capacity at approval", async () => {
    await setEvent("max_registered_participants = 4, waitlist_enabled = true");
    const first = await db.team(FOUR_MBAS);
    const second = await db.team(FOUR_MBAS, { name: "Second" });
    const third = await db.team(FOUR_MBAS, { name: "Third" });
    await db.rpc(first.captain, "request_registration", first.id);
    await db.rpc(second.captain, "request_registration", second.id);
    const reviewer = await organizer();

    const approvals = await Promise.allSettled([
      db.rpc(reviewer, "organizer_approve_team", first.id),
      db.rpc(reviewer, "organizer_approve_team", second.id),
    ]);

    expect(approvals.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.rpc(third.captain, "request_registration", third.id)).toBe("waitlisted");
    expect(await statusOf(third.captain)).toBe("Waitlisted");
    await expect(db.rpc(reviewer, "organizer_approve_team", third.id)).rejects.toThrow(CAPACITY);
    await setEvent("max_registered_participants = 12");
    await db.rpc(reviewer, "organizer_approve_team", third.id);
    expect((await db.teamRow(third.id)).waitlisted_at).toBeNull();
  });

  it("does not waitlist an otherwise invalid team", async () => {
    await setEvent("max_registered_participants = 1, waitlist_enabled = true");
    const team = await db.team(["mba", "mba", "mba"]);
    await expect(db.rpc(team.captain, "request_registration", team.id)).rejects.toThrow(SIZE);
  });
});

describe("P0.3 acceptance: cutoff", () => {
  it("rejects every eligibility-affecting participant action after the deadline", async () => {
    const team = await db.team(["mba", "mba", "mba"]);
    const full = await db.team(FOUR_MBAS, { name: "Full" });
    const pending = await db.team(FOUR_MBAS, { name: "Pending" });
    await db.rpc(pending.captain, "request_registration", pending.id);
    await db.rpc(team.captain, "update_team_listing", team.id, "Team", true, "", "");
    const invitee = await db.student();
    const invitation = await db.invite(team.captain, team.id, invitee);
    const outsider = await db.student();
    await closeRegistration();

    const attempts: [Student, string, ...unknown[]][] = [
      [outsider, "create_team", EVENT_ID, "Late"],
      [outsider, "request_to_join", team.id],
      [invitee, "respond_to_invitation", invitation, true],
      [team.captain, "invite_to_team", team.id, outsider.email, null],
      [team.others[0]!, "leave_team", team.id],
      [team.captain, "remove_member", team.id, team.others[0]!.id],
      [team.captain, "withdraw_team", team.id],
      [pending.captain, "cancel_registration_request", pending.id],
    ];
    for (const [user, fn, ...args] of attempts) {
      await expect(db.rpc(user, fn, ...args), fn).rejects.toThrow(CUTOFF);
    }
    await expect(db.rpc(full.captain, "request_registration", full.id)).rejects.toThrow(CUTOFF);
    expect(await statusOf(outsider)).toBe("Registration closed");
    expect(await statusOf(team.captain)).toBe("Registration closed");
    expect((await db.teamRow(team.id)).size).toBe(3);
  });

  it("still lets organizers approve a request made before the deadline", async () => {
    const team = await db.team(FOUR_MBAS);
    await db.rpc(team.captain, "request_registration", team.id);
    await closeRegistration();
    await db.rpc(await organizer(), "organizer_approve_team", team.id);
    expect((await db.teamRow(team.id)).status).toBe("registered");
  });

  it("requires registration to be enabled to request it, but not to form a team", async () => {
    await setEvent("registration_enabled = false");
    const team = await db.team(FOUR_MBAS);
    await expect(db.rpc(team.captain, "request_registration", team.id)).rejects.toThrow(
      /not currently open/
    );
  });
});

describe("P0.3 acceptance: organizer override", () => {
  it("registers a late, over-capacity exception with a logged reason", async () => {
    await setEvent("max_registered_participants = 1");
    const team = await db.team(["mba", "one_year_masters", "one_year_masters", "one_year_masters"]);
    await closeRegistration();
    const reviewer = await organizer();

    await expect(
      db.rpc(reviewer, "organizer_override_registration", team.id, "  ")
    ).rejects.toThrow(/reason is required/);
    await db.rpc(reviewer, "organizer_override_registration", team.id, "Approved by committee");

    expect(await db.teamRow(team.id)).toMatchObject({ status: "registered", team_number: 1 });
    const [log] = await db.sql<{ actor_user_id: string; reason: string; metadata: object }>(
      "select * from public.audit_events where action = 'team.registration_override'"
    );
    expect(log).toMatchObject({ actor_user_id: reviewer.id, reason: "Approved by committee" });
    expect(JSON.stringify(log!.metadata)).toMatch(/deadline has passed.*at least 2 MBA/);
  });

  it("never waives team size", async () => {
    const team = await db.team(["mba", "mba", "mba"]);
    await expect(
      db.rpc(await organizer(), "organizer_override_registration", team.id, "please")
    ).rejects.toThrow(SIZE);
  });

  it("requires an MFA-verified organizer", async () => {
    const team = await db.team(FOUR_MBAS);
    const noMfa = await db.student({ role: "organizer", aal: "aal1" });
    await expect(
      db.rpc(noMfa, "organizer_override_registration", team.id, "x")
    ).rejects.toThrow(/MFA/);
    await expect(db.rpc(noMfa, "organizer_list_teams", EVENT_ID)).rejects.toThrow(/MFA/);
  });

  it("returns a registered team to forming and keeps its number for re-registration", async () => {
    const first = await registerTeam();
    const second = await registerTeam();
    expect([first.number, second.number]).toEqual([1, 2]);

    await db.rpc(first.reviewer, "organizer_return_team", first.id, "Roster change");
    expect(await db.teamRow(first.id)).toMatchObject({ status: "forming", team_number: 1 });
    await db.rpc(first.captain, "request_registration", first.id);
    expect(await db.rpc(first.reviewer, "organizer_approve_team", first.id)).toBe(1);

    await db.rpc(first.reviewer, "organizer_withdraw_team", first.id, "Dropped out");
    expect((await registerTeam()).number).toBe(3);
    await expect(
      db.sql("update public.teams set team_number = 9 where id = $1", [second.id])
    ).rejects.toThrow(/permanent/);
  });
});

describe("P0.3 with the organizer dashboard's team actions", () => {
  const setStatus = (reviewer: Student, teamId: string, action: string) =>
    db.rpc(reviewer, "organizer_set_team_status", teamId, action, "Reason", false);

  it("frees the members of a team the dashboard withdraws", async () => {
    const team = await db.team(["mba", "mba", "mba"]);
    const [mate, third] = team.others as [Student, Student];
    const invitee = await db.student();
    await db.invite(team.captain, team.id, invitee);
    await setStatus(await organizer(), team.id, "withdraw");

    expect((await workspace(team.captain)).team).toBeNull();
    expect(await statusOf(team.captain)).toBe("Find a team");
    expect((await workspace(invitee)).invitations).toEqual([]);

    await db.rpc(team.captain, "create_team", EVENT_ID, "Second try");
    const other = await db.team(["mba"]);
    await db.rpc(mate, "respond_to_invitation", await db.invite(other.captain, other.id, mate), true);
    expect((await workspace(mate)).team?.id).toBe(other.id);

    // Reinstating brings back only the people who have not moved on, with a captain.
    await setStatus(await organizer(), team.id, "return_to_forming");
    expect((await workspace(third)).team).toMatchObject({ id: team.id, isCaptain: true });
    expect(await db.teamRow(team.id)).toMatchObject({ status: "forming", size: 1 });
  });

  it("numbers teams uniquely across both approval paths", async () => {
    const reviewer = await organizer();
    const first = await db.team(FOUR_MBAS);
    await setStatus(reviewer, first.id, "register");
    const second = await registerTeam();
    const third = await db.team(FOUR_MBAS);
    await setStatus(reviewer, third.id, "register");

    expect(await db.teamRow(first.id)).toMatchObject({ status: "registered", team_number: 1 });
    expect(second.number).toBe(2);
    expect(await db.teamRow(third.id)).toMatchObject({ status: "registered", team_number: 3 });
  });

  it("does not exceed capacity when both approval paths run at once", async () => {
    await setEvent("max_registered_participants = 4");
    const first = await db.team(FOUR_MBAS);
    const second = await db.team(FOUR_MBAS);
    await db.rpc(first.captain, "request_registration", first.id);
    await db.rpc(second.captain, "request_registration", second.id);
    const reviewer = await organizer();

    const results = await Promise.allSettled([
      db.rpc(reviewer, "organizer_approve_team", first.id),
      setStatus(reviewer, second.id, "register"),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("clears the waitlist mark when the dashboard moves a team on", async () => {
    await setEvent("max_registered_participants = 1, waitlist_enabled = true");
    const team = await db.team(FOUR_MBAS);
    await db.rpc(team.captain, "request_registration", team.id);
    await setStatus(await organizer(), team.id, "return_to_forming");

    expect(await db.teamRow(team.id)).toMatchObject({ status: "forming", waitlisted_at: null });
  });

  it("does not reinstate a withdrawn team once every member has moved on", async () => {
    const team = await db.team(["mba", "mba"]);
    const reviewer = await organizer();
    await setStatus(reviewer, team.id, "withdraw");
    for (const member of [team.captain, ...team.others]) {
      await db.rpc(member, "create_team", EVENT_ID, "Moved on");
    }

    await expect(setStatus(reviewer, team.id, "return_to_forming")).rejects.toThrow(
      "no_members_to_reinstate"
    );
    expect(await db.teamRow(team.id)).toMatchObject({ status: "withdrawn", size: 0 });
  });

  it("does not revive invitations or join requests when a withdrawn team is reinstated", async () => {
    const team = await db.team(["mba", "mba"]);
    const invitee = await db.student();
    const applicant = await db.student();
    await db.invite(team.captain, team.id, invitee);
    await db.rpc(team.captain, "update_team_listing", team.id, "Maize", true, "", "");
    await db.rpc(applicant, "request_to_join", team.id);
    const reviewer = await organizer();

    await setStatus(reviewer, team.id, "withdraw");
    await setStatus(reviewer, team.id, "return_to_forming");

    expect((await workspace(invitee)).invitations).toEqual([]);
    expect((await workspace(applicant)).invitations).toEqual([]);
    expect((await workspace(team.captain)).team).toMatchObject({ pending: [] });
    expect(
      await db.sql("select direction, status from public.team_invitations where team_id = $1 and status <> 'accepted' order by direction", [team.id])
    ).toEqual([
      { direction: "team_invite", status: "revoked" },
      { direction: "join_request", status: "revoked" },
    ]);
  });
});

describe("P0.3 team finder and privacy", () => {
  it("lists only opted-in students with the fields they agreed to publish", async () => {
    const viewer = await db.student();
    const listed = await db.student({ program: "one_year_masters", name: "Listed Student" });
    await db.student();
    await db.sql("update public.profiles set bio = 'My bio', skills = '{SQL}' where id = $1", [
      listed.id,
    ]);
    await db.rpc(listed, "set_directory_listing", EVENT_ID, true, false, true, "Evenings");

    const { students } = await directory(viewer);

    expect(students).toEqual([
      {
        userId: listed.id,
        name: "Listed Student",
        program: "one_year_masters",
        bio: null,
        skills: ["SQL"],
        availability: "Evenings",
      },
    ]);
    expect(JSON.stringify(students)).not.toContain("@");
    await db.rpc(listed, "set_directory_listing", EVENT_ID, false, false, false, null);
    expect((await directory(viewer)).students).toEqual([]);
  });

  it("publishes what the profile form's opt-in promises until a listing narrows it", async () => {
    const viewer = await db.student();
    const listed = await db.student({ name: "Profile Opt In" });
    await db.sql(
      "update public.profiles set bio = 'My bio', skills = '{SQL}', experience = 'Private' where id = $1",
      [listed.id]
    );
    await db.as(listed, "update public.profiles set discoverable_opt_in = true where id = $1", [
      listed.id,
    ]);

    expect((await directory(viewer)).students).toEqual([
      {
        userId: listed.id,
        name: "Profile Opt In",
        program: "mba",
        bio: "My bio",
        skills: ["SQL"],
        availability: null,
      },
    ]);
    expect((await workspace(listed)).listing).toMatchObject({ showBio: true, showSkills: true });

    await db.rpc(listed, "set_directory_listing", EVENT_ID, true, false, false, null);
    expect((await directory(viewer)).students).toMatchObject([{ bio: null, skills: [] }]);
  });

  it("denies the public, judges and direct table reads of other students", async () => {
    const viewer = await db.student();
    const listed = await db.student();
    await db.rpc(listed, "set_directory_listing", EVENT_ID, true, true, true, null);
    const judge = await db.student({ role: "judge" });

    await expect(directory(judge)).rejects.toThrow(/verified competition participants/);
    await expect(
      db.rpc(null, "get_team_directory", EVENT_ID)
    ).rejects.toThrow(/permission denied/);
    expect(await db.as(viewer, "select * from public.profiles where id <> $1", [viewer.id])).toEqual(
      []
    );
    expect(await db.as(viewer, "select * from public.directory_listings")).toEqual([]);
  });

  it("never reveals a student's email to a captain who did not already type it", async () => {
    const captain = await db.student();
    const listed = await db.student({ name: "From Finder" });
    const applicant = await db.student({ name: "Applicant" });
    const teamId = await db.rpc<string>(captain, "create_team", EVENT_ID, "Privacy");
    await db.rpc(captain, "update_team_listing", teamId, "Privacy", true, "", "");
    await db.rpc(listed, "set_directory_listing", EVENT_ID, true, false, false, null);
    await db.rpc(captain, "invite_to_team", teamId, null, listed.id);
    await db.rpc(applicant, "request_to_join", teamId);

    const team = (await workspace(captain)).team!;

    expect(team.pending.map((p) => [p.name, p.email])).toEqual([
      ["From Finder", null],
      ["Applicant", null],
    ]);
    expect(await db.as(captain, "select * from public.team_invitations")).toEqual([]);
    const [invitation] = (await workspace(listed)).invitations;
    await db.rpc(listed, "respond_to_invitation", invitation!.id, true);
    expect(JSON.stringify(await workspace(captain))).not.toContain("@");
  });

  it("does not confirm a hidden student's email when the captain types it", async () => {
    const captain = await db.student();
    const listed = await db.student({ name: "From Finder" });
    const applicant = await db.student({ name: "Applicant" });
    const teamId = await db.rpc<string>(captain, "create_team", EVENT_ID, "Guess");
    await db.rpc(captain, "update_team_listing", teamId, "Guess", true, "", "");
    await db.rpc(listed, "set_directory_listing", EVENT_ID, true, false, false, null);
    await db.rpc(captain, "invite_to_team", teamId, null, listed.id);
    await db.rpc(applicant, "request_to_join", teamId);

    await db.rpc(captain, "invite_to_team", teamId, listed.email, null);
    await db.rpc(captain, "invite_to_team", teamId, applicant.email, null);

    const { pending } = (await workspace(captain)).team!;
    expect(pending.map((p) => [p.name, p.email])).toEqual([
      ["From Finder", null],
      ["Applicant", null],
      [null, listed.email],
      [null, applicant.email],
    ]);
    await expect(
      db.rpc(captain, "invite_to_team", teamId, listed.email, null)
    ).rejects.toThrow(/already a pending/);
    await expect(
      db.rpc(captain, "invite_to_team", teamId, null, listed.id)
    ).rejects.toThrow(/already a pending/);

    const [invitation] = (await workspace(listed)).invitations;
    await db.rpc(listed, "respond_to_invitation", invitation!.id, true);
    expect((await workspace(captain)).team!.pending.map((p) => p.email)).toEqual([
      null,
      applicant.email,
    ]);
  });

  it("does not confirm which finder student owns an email the captain typed", async () => {
    const captain = await db.student();
    const listed = await db.student();
    const teamId = await db.rpc<string>(captain, "create_team", EVENT_ID, "Reverse");
    await db.rpc(listed, "set_directory_listing", EVENT_ID, true, false, false, null);
    await db.rpc(captain, "invite_to_team", teamId, listed.email, null);

    await db.rpc(captain, "invite_to_team", teamId, null, listed.id);

    expect((await workspace(captain)).team!.pending).toHaveLength(2);
  });

  it("accepts only @umich.edu invitations, including for students who have not signed in yet", async () => {
    const captain = await db.student();
    const teamId = await db.rpc<string>(captain, "create_team", EVENT_ID, "Early");

    await expect(
      db.rpc(captain, "invite_to_team", teamId, "someone@gmail.com", null)
    ).rejects.toThrow(/@umich.edu/);
    await db.rpc(captain, "invite_to_team", teamId, "Later.Synth@UMICH.edu", null);
    const later = await db.student();
    await db.sql("update public.profiles set email = 'later.synth@umich.edu' where id = $1", [
      later.id,
    ]);

    const [invitation] = (await workspace(later)).invitations;
    await db.rpc(later, "respond_to_invitation", invitation!.id, true);
    expect((await db.teamRow(teamId)).size).toBe(2);
  });

  it("rejects a join request from a student whose participant role was revoked", async () => {
    const captain = await db.student();
    const applicant = await db.student();
    const teamId = await db.rpc<string>(captain, "create_team", EVENT_ID, "Revoked");
    await db.rpc(captain, "update_team_listing", teamId, "Revoked", true, "", "");
    await db.rpc(applicant, "request_to_join", teamId);
    await db.sql("update public.role_assignments set revoked_at = now() where user_id = $1", [
      applicant.id,
    ]);
    const [request] = (await workspace(captain)).team!.pending;

    await expect(db.rpc(captain, "respond_to_invitation", request!.id, true)).rejects.toThrow(
      /no longer a verified participant/
    );
    expect((await db.teamRow(teamId)).size).toBe(1);
    await db.rpc(captain, "respond_to_invitation", request!.id, false);
  });

  it("requires a complete profile to opt in", async () => {
    const incomplete = await db.student({ program: null });
    await expect(
      db.rpc(incomplete, "set_directory_listing", EVENT_ID, true, false, false, null)
    ).rejects.toThrow(/profile/);
  });

  it("freezes a member's program once registration is requested", async () => {
    const team = await db.team(FOUR_MBAS);
    const change = (user: Student) =>
      db.as(user, "update public.profiles set program_category = 'one_year_masters' where id = $1", [
        user.id,
      ]);
    await change(team.others[0]!);
    await db.rpc(team.captain, "request_registration", team.id);
    await expect(change(team.others[1]!)).rejects.toThrow(/cannot change/);
  });

  it("allows a member with a locked legacy program to update their bio", async () => {
    const team = await db.team(["mba", "mba", "mba", "other_needs_review"]);
    const student = team.others[2]!;
    await db.rpc(await organizer(), "organizer_override_registration", team.id, "Approved by committee");
    await expect(db.as(student, "update public.profiles set program_category = 'mba' where id = $1", [student.id]))
      .rejects.toThrow(/cannot change/);
    const rows = await db.as(student, `update public.profiles set bio = 'Updated bio'
      where id = $1 returning program_category, bio`, [student.id]);
    expect(rows).toEqual([{ program_category: "other_needs_review", bio: "Updated bio" }]);
  });
});
