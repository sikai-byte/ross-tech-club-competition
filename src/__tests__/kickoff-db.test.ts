// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { KickoffData, Material } from "@/lib/kickoff/model";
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

const read = (actor: Student | null, manage = false) =>
  db.serviceRpc<KickoffData>("kickoff_read", EVENT_ID, actor?.id ?? null, actor?.aal ?? null, manage);
const download = (actor: Student | null, material: string) =>
  db.serviceRpc<{ filename: string; content: string } | null>("kickoff_download", EVENT_ID, actor?.id ?? null, material);
const mutate = (action: string, input: Record<string, unknown>, actor = organizer) =>
  db.serviceRpc("kickoff_mutate", EVENT_ID, actor.id, actor.aal, action, input);

const contents = Buffer.from("id,example\n1,synthetic\n");
async function upload(kind: Material["kind"], audience: Material["audience"], title: string) {
  await mutate("upload", { kind, audience, title, filename: "synthetic.csv",
    content: contents.toString("base64"), update_note: "Synthetic release update" });
  const material = (await read(organizer, true)).materials.find((item) => item.title === title)!;
  expect(material).not.toHaveProperty("contents");
  return material;
}

async function team(confirm = true) {
  const team = await db.team(["remote_mba", "weekend_mba", "one_year_masters", "mba"]);
  if (confirm) {
    await db.rpc(team.captain, "request_registration", team.id);
    await db.rpc(organizer, "organizer_approve_team", team.id);
  }
  return team;
}

describe("kickoff permissions and releases on PostgreSQL", () => {
  it("rejects a queued kickoff mutation when organizer access is revoked before it acquires the event lock", async () => {
    const revoker = await db.student({ role: "organizer", aal: "aal2" });
    let queued: Promise<unknown> | undefined;
    await db.transactionAs(revoker, async (client) => {
      await client.query("select public.organizer_revoke_access($1, $2, $3)", [
        EVENT_ID, organizer.id, "End organizer access",
      ]);
      const { rows: [revoking] } = await client.query<{ pid: number }>("select pg_backend_pid() as pid");
      queued = mutate("lock", { reason: "Kickoff roster freeze" }).then(() => null, (error: unknown) => error);
      await expect.poll(async () => {
        const [row] = await db.sql<{ waiting: boolean }>(`select exists (
          select 1 from pg_stat_activity where wait_event_type = 'Lock'
            and $1::integer = any(pg_blocking_pids(pid))
            and query like 'select public.kickoff_mutate(%'
        ) as waiting`, [revoking!.pid]);
        return row?.waiting;
      }).toBe(true);
    });
    expect(await queued).toMatchObject({ code: "42501", message: expect.stringContaining("MFA is required") });
    expect(await db.sql("select kickoff_locked_at from public.events where id = $1", [EVENT_ID]))
      .toEqual([{ kickoff_locked_at: null }]);
    expect(await db.sql("select 1 from public.audit_events where action = 'kickoff.lock'")).toEqual([]);
  });

  it("rejects registration window edits after kickoff lock without discarding the draft, then publishes copy alone", async () => {
    await db.as(organizer, `insert into public.event_content_drafts (event_id, copy)
      select id, jsonb_build_object(
        'name', name, 'term_label', term_label, 'tagline', 'Updated contest tagline',
        'hero_summary', hero_summary, 'prize_copy', prize_copy, 'contact_emails', contact_emails,
        'registration_enabled', registration_enabled, 'registration_open_at', registration_open_at,
        'registration_close_at', registration_close_at
      ) from public.events where id = $1`, [EVENT_ID]);
    const [draft] = await db.as<{ copy: Record<string, unknown> }>(organizer,
      "select copy from public.event_content_drafts where event_id = $1", [EVENT_ID]);
    expect(draft?.copy.registration_enabled).toBe(true);

    await mutate("lock", { reason: "Kickoff roster freeze" });
    const { registration_enabled, registration_open_at, registration_close_at, ...copy } = draft!.copy;
    for (const change of [
      { registration_enabled },
      { registration_open_at: registration_open_at ?? "2027-01-01T12:00:00Z" },
      { registration_close_at },
    ]) {
      await expect(db.rpc(organizer, "publish_event_copy", EVENT_ID, { ...copy, ...change }))
        .rejects.toMatchObject({ code: "PT409", message: expect.stringContaining("Registration is locked at kickoff") });
    }
    expect(await db.as(organizer, "select copy from public.event_content_drafts where event_id = $1", [EVENT_ID]))
      .toEqual([draft]);
    expect(await db.sql("select tagline from public.events where id = $1", [EVENT_ID]))
      .not.toEqual([{ tagline: "Updated contest tagline" }]);

    await db.rpc(organizer, "publish_event_copy", EVENT_ID, copy);

    expect(await db.sql(`select tagline, registration_enabled, registration_close_at = kickoff_locked_at as cutoff_matches_lock
      from public.events where id = $1`, [EVENT_ID])).toEqual([
      { tagline: "Updated contest tagline", registration_enabled: false, cutoff_matches_lock: true },
    ]);
    expect(await db.as(organizer, "select copy from public.event_content_drafts where event_id = $1", [EVENT_ID]))
      .toEqual([]);
  });

  it("blocks direct tables and RPCs, even for an MFA organizer, while independently checking role and MFA behind the server", async () => {
    const student = await db.student();
    const aal1 = { ...organizer, aal: "aal1" } as const;
    const draft = await upload("case_packet", "public", "Draft case");
    const tables = await db.sql<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(
      "select relname, relrowsecurity, relforcerowsecurity from pg_class where relname in ('kickoff_materials','kickoff_onboarding','kickoff_finalists','kickoff_devin_provisioning')");
    expect(tables).toHaveLength(4);
    expect(tables.every((table) => table.relrowsecurity && table.relforcerowsecurity)).toBe(true);
    for (const role of [null, student, organizer]) {
      for (const table of tables) {
        await expect(db.as(role, `select * from public.${table.relname}`)).rejects.toThrow(/permission denied/);
      }
      await expect(db.rpc(role, "kickoff_read", EVENT_ID, organizer.id, "aal2", true)).rejects.toThrow(/permission denied/);
      await expect(db.rpc(role, "kickoff_download", EVENT_ID, organizer.id, draft.id)).rejects.toThrow(/permission denied/);
      await expect(db.rpc(role, "kickoff_mutate", EVENT_ID, organizer.id, "aal2", "publish", { id: draft.id })).rejects.toThrow(/permission denied/);
    }
    await expect(db.as(organizer, "update public.events set kickoff_locked_at = now(), registration_enabled = false where id = $1", [EVENT_ID]))
      .rejects.toThrow(/Use kickoff operations/);
    for (const role of [aal1, { ...student, aal: "aal2" } as const]) {
      await expect(read(role, true)).rejects.toThrow(/MFA is required/);
      await expect(mutate("publish", { id: draft.id }, role)).rejects.toThrow(/MFA is required/);
    }
    await db.sql("update public.role_assignments set revoked_at = now() where user_id = $1", [organizer.id]);
    await expect(mutate("publish", { id: draft.id })).rejects.toThrow(/MFA is required/);
  });

  it("releases sample and full independently, respects the database clock, and revokes downloads upon archival", async () => {
    const confirmed = await team();
    const sample = await upload("sample_dataset", "public", "Sample v1");
    const full = await upload("full_dataset", "registered_teams", "Full v1");
    const next = await upload("sample_dataset", "public", "Sample v2");
    expect([sample.version, full.version, next.version]).toEqual([1, 1, 2]);
    await expect(upload("full_dataset", "public", "Unsafe audience")).rejects.toThrow(/check constraint/);
    expect(await download(null, sample.id)).toBeNull();
    expect(await download(confirmed.captain, full.id)).toBeNull();

    await mutate("publish", { id: sample.id });
    await mutate("schedule", { id: full.id, release_at: new Date(Date.now() + 3600_000).toISOString() });
    expect((await read(null)).materials.map((m) => m.id)).toEqual([sample.id]);
    expect((await read(confirmed.captain)).materials.map((m) => m.id)).toEqual([sample.id]);
    expect((await download(null, sample.id))!.filename).toBe("synthetic.csv");
    expect(Buffer.from((await download(null, sample.id))!.content, "base64")).toEqual(contents);
    expect(await download(confirmed.captain, full.id)).toBeNull();
    await expect(mutate("schedule", { id: next.id, release_at: "2000-01-01T00:00Z" })).rejects.toThrow(/future release/);

    await db.sql("update public.kickoff_materials set release_at = now() - interval '1 second' where id = $1", [full.id]);
    expect((await read(confirmed.captain)).materials.map((m) => m.id)).toEqual(expect.arrayContaining([sample.id, full.id]));
    expect(await download(confirmed.captain, full.id)).not.toBeNull();
    expect(await download(null, full.id)).toBeNull();
    expect(await download(await db.student(), full.id)).toBeNull();
    await mutate("archive", { id: full.id });
    expect(await download(confirmed.captain, full.id)).toBeNull();
    expect((await read(confirmed.captain)).materials.map((m) => m.id)).toEqual([sample.id]);
    const audit = await db.as<{ action: string; actor_user_id: string }>(organizer,
      "select action, actor_user_id from public.audit_events where target_id = $1 order by created_at", [full.id]);
    expect(audit).toEqual(["upload", "schedule", "archive"].map((action) => ({
      action: "kickoff." + action, actor_user_id: organizer.id,
    })));
  });

  it("uses scoped eligibility, judge and finalist roles for both listings and files", async () => {
    const registered = await team();
    const other = await team();
    const eligible = await db.student();
    const undeclared = await db.student({ program: null });
    const judge = await db.student({ role: "judge" });
    const rubric = await upload("rubric", "judges", "Judge rubric");
    const schema = await upload("schema", "participants", "Eligible schema");
    const casePacket = await upload("case_packet", "finalists", "Finalist packet");
    for (const material of [rubric, schema, casePacket]) await mutate("publish", { id: material.id });

    expect(await download(eligible, schema.id)).not.toBeNull();
    expect(await download(undeclared, schema.id)).toBeNull();
    expect(await download(judge, rubric.id)).not.toBeNull();
    expect(await download(judge, schema.id)).toBeNull();
    expect(await download(eligible, rubric.id)).toBeNull();
    expect(await download(registered.captain, casePacket.id)).toBeNull();
    await mutate("finalist", { id: registered.id, enabled: true, reason: "Approved finalist list" });
    expect(await download(registered.others[0]!, casePacket.id)).not.toBeNull();
    expect(await download(other.captain, casePacket.id)).toBeNull();
    expect((await read(registered.captain)).materials.map((m) => m.id)).toEqual(expect.arrayContaining([schema.id, casePacket.id]));
    await mutate("finalist", { id: registered.id, enabled: false, reason: "Corrected list" });
    expect(await download(registered.captain, casePacket.id)).toBeNull();
    await db.sql("update public.events set status = 'archived' where id = $1", [EVENT_ID]);
    expect(await read(registered.captain)).toBeNull();
    expect(await download(judge, rubric.id)).toBeNull();
  });

  it("exposes only the caller’s accepted roster, approved milestone and Devin onboarding, and locks confirmed teams only", async () => {
    const confirmed = await team();
    const forming = await team(false);
    const pending = await team(false);
    await db.rpc(pending.captain, "request_registration", pending.id);
    await db.sql(`insert into public.milestones (event_id, title, starts_at, display_label, publication_status)
      values ($1, 'Past', now() - interval '1 hour', 'Past', 'approved'),
      ($1, 'Draft sooner', now() + interval '1 hour', 'Draft', 'draft'),
      ($1, 'Kickoff', now() + interval '2 hours', 'Kickoff', 'approved')`, [EVENT_ID]);
    await mutate("onboarding", { instructions: "Read the welcome guide", access_url: "https://example.org/devin",
      acceptable_use: "Use synthetic data", office_hours: "Tuesday afternoon" });
    await mutate("devin_publish", {});
    expect(await read(forming.captain)).toMatchObject({ onboarding: null, team: null, next_milestone: null, lock: null });
    expect(await read(confirmed.others[0]!)).toMatchObject({
      onboarding: { acceptable_use: "Use synthetic data" }, next_milestone: { title: "Kickoff" },
      team: { status: "registered", team_number: 1, members: expect.arrayContaining(
        confirmed.members.map((m) => expect.objectContaining({ id: m.id }))) },
    });
    const roster = (await read(confirmed.captain)).team!.members;
    expect(roster).toHaveLength(4);
    expect(roster.every((m) => !Object.hasOwn(m, "email") && !Object.hasOwn(m, "member_role"))).toBe(true);
    await expect(mutate("lock", { reason: "" })).rejects.toThrow(/reason is required/);
    await mutate("lock", { reason: "Kickoff roster freeze" });
    expect(await db.sql(`select registration_enabled, registration_close_at = kickoff_locked_at as cutoff_matches_lock
      from public.events where id = $1`, [EVENT_ID])).toEqual([{ registration_enabled: false, cutoff_matches_lock: true }]);
    expect(await db.teamRow(confirmed.id)).toMatchObject({ status: "locked", team_number: 1 });
    expect(await db.teamRow(forming.id)).toMatchObject({ status: "forming", team_number: null });
    expect(await db.teamRow(pending.id)).toMatchObject({ status: "pending_review", team_number: null });
    await expect(db.rpc(forming.others[0]!, "leave_team", forming.id)).rejects.toThrow(/deadline has passed/);
    await expect(db.rpc(await db.student(), "create_team", EVENT_ID, "Late team")).rejects.toThrow(/deadline has passed/);
    expect((await read(organizer, true)).lock).toMatchObject({ registered_count: 0, locked_count: 1 });
    expect(await db.sql("select reason, actor_user_id, metadata from public.audit_events where action = 'kickoff.lock'"))
      .toEqual([{ reason: "Kickoff roster freeze", actor_user_id: organizer.id, metadata: { teams_locked: 1 } }]);
    await db.rpc(organizer, "organizer_override_registration", pending.id, "Approved deadline exception");
    await mutate("lock", { reason: "Freeze exception team roster" });
    expect(await db.teamRow(pending.id)).toMatchObject({ status: "locked", team_number: 2 });
  });

  it("skips an in-progress milestone when selecting the next approved milestone", async () => {
    const confirmed = await team();
    await db.sql(`insert into public.milestones (event_id, title, starts_at, ends_at, display_label, publication_status)
      values ($1, 'In progress', now() - interval '1 hour', now() + interval '1 hour', 'Today', 'approved'),
      ($1, 'Next session', now() + interval '2 hours', null, 'Later today', 'approved')`, [EVENT_ID]);

    expect((await read(confirmed.captain)).next_milestone).toMatchObject({ title: "Next session" });
  });

  it("keeps Access Devin private until its release and shows each student only their own manual provisioning status", async () => {
    const confirmed = await team();
    const forming = await team(false);
    const invited = confirmed.captain;
    const active = confirmed.others[0]!;
    const draft = { instructions: "Use the approved guide", access_url: "https://example.org/guide",
      acceptable_use: "Use synthetic data", office_hours: "Tuesday afternoon" };
    await expect(mutate("devin_publish", {})).rejects.toThrow(/Save onboarding as a draft/);
    await mutate("onboarding", draft);
    await mutate("devin_status", { id: invited.id, status: "invited" });
    await mutate("devin_status", { id: active.id, status: "active" });
    await expect(mutate("devin_status", { id: forming.captain.id, status: "active" })).rejects.toThrow(/Confirmed participant/);
    await expect(mutate("devin_status", { id: invited.id, status: "active" }, { ...organizer, aal: "aal1" }))
      .rejects.toThrow(/MFA is required/);
    expect(await read(invited)).toMatchObject({ onboarding: null, onboarding_draft: null, devin_status: null, provisioning: null });
    expect((await read(organizer, true)).provisioning).toHaveLength(4);

    await mutate("devin_schedule", { release_at: new Date(Date.now() + 3600_000).toISOString() });
    await mutate("onboarding", { ...draft, instructions: "Unreleased edit" });
    expect((await read(invited)).onboarding).toBeNull();
    await db.sql("update public.kickoff_onboarding set release_at = now() - interval '1 second' where state = 'scheduled'");
    expect(await read(invited)).toMatchObject({
      onboarding: { instructions: draft.instructions }, devin_status: "invited", provisioning: null,
    });
    expect((await read(active)).devin_status).toBe("active");
    expect((await read(confirmed.others[1]!)).devin_status).toBe("not_requested");
    expect((await read(forming.captain)).onboarding).toBeNull();
    expect((await read(null)).onboarding).toBeNull();
    await mutate("devin_schedule", { release_at: new Date(Date.now() + 3600_000).toISOString() });
    expect((await read(invited)).onboarding?.instructions).toBe(draft.instructions);
    await mutate("devin_publish", {});
    expect((await read(invited)).onboarding?.instructions).toBe("Unreleased edit");
    expect((await read(organizer, true)).onboarding_scheduled_at).toBeNull();
    await mutate("devin_withdraw", {});
    expect(await read(invited)).toMatchObject({ onboarding: null, devin_status: null });
    expect(await db.sql("select actor_user_id, metadata from public.audit_events where action = 'kickoff.devin_status' and target_id = $1", [invited.id]))
      .toEqual([{ actor_user_id: organizer.id, metadata: { status: "invited" } }]);
  });
});
