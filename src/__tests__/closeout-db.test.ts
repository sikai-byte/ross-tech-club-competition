// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { emptyPublicCloseout, type CloseoutState, type PublicCloseout } from "@/lib/closeout/model";
import { EVENT_ID, startTeamDatabase, type Student, type TeamDatabase } from "./helpers/team-db";

let db: TeamDatabase;
let organizer: Student;
const repo = "https://github.com/ross-tech-club/showcase";
const survey = "https://example.com/survey";
const consentAndSecurity = { team_consent_verified: true, security_review_passed: true };
const publishedEntry = {
  product_title: "Campus Shuttle", approved_summary: "A route planner.",
  team_consented: true, organizer_approved: true, public_repo_url: repo,
};

beforeAll(async () => { db = await startTeamDatabase(); }, 120_000);
afterAll(async () => db?.stop());
beforeEach(async () => {
  await db.reset();
  organizer = await db.student({ role: "organizer", aal: "aal2" });
});

const command = <T = unknown>(name: string, ...params: unknown[]) =>
  db.serviceRpc<T>(`closeout_${name}`, EVENT_ID, organizer.id, organizer.aal, ...params);
const state = () => command<CloseoutState>("organizer_state");
const publicState = () => db.serviceRpc<PublicCloseout>("closeout_public_showcase", EVENT_ID);

async function finalist(name: string) {
  const team = await db.team(["mba", "remote_mba", "weekend_mba", "one_year_masters"], { name });
  await db.rpc(team.captain, "request_registration", team.id);
  await db.rpc(organizer, "organizer_approve_team", team.id);
  await db.sql("insert into public.kickoff_finalists (team_id) values ($1)", [team.id]);
  return team;
}

it("denies direct client and spoofed RPC access; requires an active event-scoped MFA organizer", async () => {
  const judge = await db.student({ role: "judge", aal: "aal2" });
  const tableNames = ["closeout_settings", "sponsor_handoff_items", "showcase_entries"];
  const tables = await db.sql<{ relname: string; enabled: boolean }>(
    "select relname, relrowsecurity and relforcerowsecurity as enabled from pg_class where relkind = 'r' and relname = any($1)",
    [tableNames],
  );
  expect(tables).toHaveLength(3);
  expect(tables.every((table) => table.enabled)).toBe(true);
  for (const actor of [null, judge, organizer]) {
    for (const table of tableNames) {
      await expect(db.as(actor, `select * from public.${table}`)).rejects.toThrow(/permission denied/);
    }
    await expect(db.rpc(actor, "closeout_organizer_state", EVENT_ID, organizer.id, "aal2"))
      .rejects.toThrow(/permission denied/);
    await expect(db.rpc(actor, "closeout_save_settings", EVENT_ID, organizer.id, "aal2", {}))
      .rejects.toThrow(/permission denied/);
    await expect(db.rpc(actor, "closeout_public_showcase", EVENT_ID)).rejects.toThrow(/permission denied/);
  }
  await expect(db.serviceRpc("closeout_organizer_state", EVENT_ID, organizer.id, "aal1")).rejects.toThrow(/MFA/);
  await expect(db.serviceRpc("closeout_save_settings", EVENT_ID, judge.id, judge.aal, {})).rejects.toThrow(/MFA/);
  await expect(state()).resolves.toMatchObject({ settings: null, teams: [], handoff_items: [] });

  const second = await command<string>("create_next_year_event", "next-event", "Next event");
  await expect(db.serviceRpc("closeout_organizer_state", second, organizer.id, "aal2")).rejects.toThrow(/MFA/);
  await db.sql("update public.role_assignments set revoked_at = now() where user_id = $1", [organizer.id]);
  await expect(state()).rejects.toThrow(/MFA/);
});

it("enforces separate sponsor and public decisions and filters private/unapproved data at the database", async () => {
  const approved = await finalist("Approved finalist");
  const pending = await finalist("Pending finalist");
  const nonFinalist = await db.team(["mba", "remote_mba", "weekend_mba", "one_year_masters"]);
  const handoff = (fields: object) => command("upsert_handoff", approved.id, fields);
  const showcase = (fields: object) => command("upsert_showcase_entry", approved.id, fields);

  await expect(publicState()).resolves.toEqual(emptyPublicCloseout);
  await expect(command("save_settings", { survey_published: true, survey_url: "http://example.com" }))
    .rejects.toThrow(/check constraint/);
  await expect(command("upsert_showcase_entry", nonFinalist.id, publishedEntry)).rejects.toThrow(/finalist/);
  await expect(showcase({ ...publishedEntry, team_consented: false })).rejects.toThrow(/requires_consent/);
  await expect(handoff({ ...consentAndSecurity, sponsor_repo_access_approved: true }))
    .rejects.toThrow(/sponsor_prerequisites/);
  await expect(handoff({ team_consent_verified: true, public_repo_visibility_approved: true }))
    .rejects.toThrow(/public_prerequisites/);
  await expect(handoff({ ...consentAndSecurity, sponsor_access_granted: true }))
    .rejects.toThrow(/grant_approval/);

  await handoff({
    ...consentAndSecurity, agreement_scope_verified: true, sponsor_repo_access_approved: true,
    sponsor_repo_access_scope: "sponsor_read_only", sponsor_access_granted: true, public_repo_url: repo,
    handoff_notes: "Private checklist details",
  });
  await showcase(publishedEntry);
  await command("upsert_showcase_entry", pending.id, { ...publishedEntry, organizer_approved: false });
  await command("save_settings", { recap_summary: "Approved recap", survey_url: survey, survey_published: true });
  await expect(publicState()).resolves.toEqual({ ...emptyPublicCloseout, survey_url: survey });

  await command("save_settings", {
    showcase_published: true, recap_summary: "Approved recap", recap_published: true, survey_url: survey,
  });
  const projection = await publicState();
  expect(projection).toMatchObject({ recap_summary: "Approved recap", survey_url: null, entries: [
    { team_name: "Approved finalist", product_title: "Campus Shuttle", public_repo_url: null },
  ] });
  expect(Object.keys(projection.entries[0]!).sort()).toEqual([
    "approved_summary", "award_label", "demo_url", "product_title", "public_repo_url",
    "team_name", "team_number", "walkthrough_url",
  ]);

  await handoff({ ...consentAndSecurity, public_repo_visibility_approved: true, public_repo_url: repo });
  await expect(publicState()).resolves.toMatchObject({ entries: [{ public_repo_url: repo }] });
  await expect(state()).resolves.toMatchObject({ handoff_items: [
    { sponsor_repo_access_approved: false, public_repo_visibility_approved: true },
  ] });
  await showcase({ ...publishedEntry, public_repo_url: "https://github.com/example/private" });
  await expect(publicState()).resolves.toMatchObject({ entries: [{ public_repo_url: null }] });
  await showcase({ ...publishedEntry, team_consented: false, organizer_approved: false });
  await expect(publicState()).resolves.toMatchObject({ entries: [] });

  const records = JSON.stringify(await state());
  expect(records).not.toContain(approved.captain.email);
  expect(records).not.toContain(approved.captain.id);
  expect(records.toLowerCase()).not.toContain("captain");
});

it("clears a recorded sponsor grant on any scope change and requires reconfirmation", async () => {
  const team = await finalist("Handoff finalist");
  const handoff = (scope: string) => command("upsert_handoff", team.id, {
    ...consentAndSecurity, agreement_scope_verified: true, sponsor_repo_access_approved: scope !== "none",
    sponsor_repo_access_scope: scope, sponsor_access_granted: true,
  });
  const saved = async () => (await state()).handoff_items[0];

  await handoff("sponsor_read_only");
  const firstGrant = (await saved())?.sponsor_access_granted_at;
  expect(firstGrant).toEqual(expect.any(String));
  await handoff("sponsor_read_only");
  expect((await saved())?.sponsor_access_granted_at).toBe(firstGrant);

  await handoff("club_mediated_handoff");
  expect(await saved()).toMatchObject({
    sponsor_repo_access_scope: "club_mediated_handoff", sponsor_access_granted_at: null,
  });
  await handoff("club_mediated_handoff");
  expect((await saved())?.sponsor_access_granted_at).toEqual(expect.any(String));

  await handoff("none");
  expect(await saved()).toMatchObject({ sponsor_repo_access_scope: "none", sponsor_access_granted_at: null });
  await expect(handoff("none")).rejects.toThrow(/grant_approval/);
});

it("records a purge, archives registration, rolls over clean settings, and keeps audit append-only", async () => {
  await finalist("Existing finalist");
  await db.sql("update public.events set max_registered_participants = 48, waitlist_enabled = true where id = $1", [EVENT_ID]);
  await expect(command("record_pii_purge", "")).rejects.toThrow(/reason/i);
  await command("record_pii_purge", "Completed the approved retention checklist.");
  await command("archive_event", "Event operations complete.");
  await command("save_settings", { retention_policy_summary: "Approved retention window" });
  expect((await state()).settings).toMatchObject({
    pii_purged_at: expect.any(String), event_archived_at: expect.any(String),
  });
  await expect(db.as(null, "select status, registration_enabled from public.events where id = $1", [EVENT_ID]))
    .resolves.toEqual([{ status: "published", registration_enabled: false }]);
  await expect(db.sql("select kickoff_locked_at is not null as locked from public.events where id = $1", [EVENT_ID]))
    .resolves.toEqual([{ locked: true }]);
  await expect(db.rpc(await db.student(), "create_team", EVENT_ID, "After archive"))
    .rejects.toThrow(/deadline has passed/);
  await expect(db.sql("select event_archived_by from public.closeout_settings where event_id = $1", [EVENT_ID]))
    .resolves.toEqual([{ event_archived_by: organizer.id }]);

  const nextId = await command<string>("create_next_year_event", "next-year", "Next-year event");
  await expect(command("create_next_year_event", "next-year", "Duplicate")).rejects.toThrow(/unique constraint/);
  await expect(db.sql(`select status, registration_enabled, registration_close_at, max_registered_participants,
    waitlist_enabled, last_team_number, kickoff_locked_at from public.events where id = $1`, [nextId]))
    .resolves.toEqual([{
      status: "draft", registration_enabled: false, registration_close_at: null,
      max_registered_participants: 48, waitlist_enabled: true, last_team_number: 0, kickoff_locked_at: null,
    }]);
  for (const table of ["teams", "team_memberships", "role_assignments", "agreement_acceptances",
    "team_invitations", "round1_submissions", "finals_submissions", "finals_assignments", "closeout_settings"]) {
    await expect(db.sql(`select count(*)::int as count from public.${table} where event_id = $1`, [nextId]))
      .resolves.toEqual([{ count: 0 }]);
  }
  await expect(state()).resolves.toMatchObject({ rollover_events: [{ slug: "next-year", status: "draft" }] });
  await expect(command("log_export", "other")).rejects.toThrow(/Unknown closeout export/);
  for (const format of ["handoff_csv", "archive_json"]) await command("log_export", format);
  await expect(db.sql(`select action, metadata->>'export_type' as export_type from public.audit_events
    where event_id = $1 and action like 'closeout.%' order by action, export_type`, [EVENT_ID]))
    .resolves.toEqual([
      { action: "closeout.archive_event", export_type: null },
      { action: "closeout.create_next_year_event", export_type: null },
      { action: "closeout.export", export_type: "archive_json" },
      { action: "closeout.export", export_type: "handoff_csv" },
      { action: "closeout.record_pii_purge", export_type: null },
      { action: "closeout.save_settings", export_type: null },
    ]);
  await expect(db.sql("update public.audit_events set metadata = '{}' where action = 'closeout.export'"))
    .rejects.toThrow(/append-only/);
  await expect(db.sql("delete from public.audit_events where action = 'closeout.export'")).rejects.toThrow(/append-only/);
});
