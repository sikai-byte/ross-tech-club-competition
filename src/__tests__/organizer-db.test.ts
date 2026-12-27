// @vitest-environment node
import { readdirSync, readFileSync } from "fs";
import path from "path";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const EVENT = "20270000-0000-4000-8000-000000000001";
const migrationsDir = path.resolve(__dirname, "../../supabase/migrations");

// Minimal stand-in for the parts of a Supabase database the migrations depend on.
const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as
    $$ select (auth.jwt() ->> 'sub')::uuid $$;
  create function auth.role() returns text language sql stable as
    $$ select auth.jwt() ->> 'role' $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const teamId = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const ORGANIZER = uid(1);
const PARTICIPANT = uid(2);
const JUDGE = uid(3);
const AGREEMENT = "20000000-0000-4000-8000-000000000001";

type Aal = "aal1" | "aal2";

let base: PGlite;
let db: PGlite;

async function addUser(n: number, program: string | null, role: string | null, accept = true) {
  await db.query("insert into auth.users (id, email) values ($1, $2)", [uid(n), `user${n}@umich.edu`]);
  await db.query(
    "insert into profiles (id, email, full_name, program_category) values ($1, $2, $3, $4)",
    [uid(n), `user${n}@umich.edu`, `User ${n}`, program]
  );
  if (role) {
    await db.query("insert into role_assignments (event_id, user_id, role) values ($1, $2, $3)", [
      EVENT,
      uid(n),
      role,
    ]);
  }
  if (accept) {
    await db.query(
      "insert into agreement_acceptances (event_id, agreement_id, user_id) values ($1, $2, $3)",
      [EVENT, AGREEMENT, uid(n)]
    );
  }
}

async function addTeam(n: number, programs: (string | null)[], accept = true) {
  const base = n * 100;
  for (const [i, program] of programs.entries()) {
    await addUser(base + i, program, "participant", accept);
  }
  await db.query(
    "insert into teams (id, event_id, name, status, created_by) values ($1, $2, $3, 'pending_review', $4)",
    [teamId(n), EVENT, `Team ${n}`, uid(base)]
  );
  for (const [i] of programs.entries()) {
    await db.query(
      "insert into team_memberships (event_id, team_id, user_id, member_role) values ($1, $2, $3, $4)",
      [EVENT, teamId(n), uid(base + i), i === 0 ? "captain" : "member"]
    );
  }
  return teamId(n);
}

/** Runs one statement as a signed-in user, subject to grants and RLS. */
function as<T = Record<string, unknown>>(
  userId: string | null,
  aal: Aal,
  sql: string,
  params: unknown[] = []
) {
  return db.transaction(async (tx: Transaction) => {
    const claims = userId ? { sub: userId, aal, role: "authenticated" } : { role: "anon" };
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await tx.exec(`set local role ${userId ? "authenticated" : "anon"}`);
    return tx.query<T>(sql, params);
  });
}

const organizer = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  as<T>(ORGANIZER, "aal2", sql, params);

const setStatus = (team: string, action: string, reason: string | null = null, override = false) =>
  organizer("select organizer_set_team_status($1, $2, $3, $4)", [team, action, reason, override]);

async function team(id: string) {
  const res = await db.query<{ status: string; team_number: number | null }>(
    "select status, team_number from teams where id = $1",
    [id]
  );
  return res.rows[0]!;
}

async function audit() {
  const res = await db.query<{
    action: string;
    actor_user_id: string | null;
    reason: string | null;
    metadata: { exceptions?: string[] };
  }>("select action, actor_user_id, reason, metadata from audit_events order by created_at");
  return res.rows;
}

beforeAll(async () => {
  db = base = new PGlite({ extensions: { citext, pgcrypto } });
  await db.exec(SUPABASE_STUB);
  for (const file of readdirSync(migrationsDir).sort()) {
    await db.exec(readFileSync(path.join(migrationsDir, file), "utf8"));
  }
  // The content migration already seeds the event; open registration without an audit entry.
  await db.exec(`
    alter table events disable trigger trg_events_audit_registration_settings;
    update events set registration_enabled = true, max_registered_participants = 150 where id = '${EVENT}';
    alter table events enable trigger trg_events_audit_registration_settings;
  `);
  await db.query(
    `insert into agreements (id, event_id, version, title, body_markdown, is_binding, publication_status)
     values ($1, $2, '1', 'Rules', 'x', true, 'approved')`,
    [AGREEMENT, EVENT]
  );
  await addUser(1, null, "organizer");
  await addUser(2, "mba", "participant");
  await addUser(3, null, "judge");
}, 60000);

beforeEach(async () => {
  db = (await base.clone()) as PGlite;
}, 30000);

describe("organizer actions are restricted to aal2 organizers", () => {
  const calls: [string, unknown[]][] = [
    ["select organizer_set_team_status($1, 'register', 'r', true)", [teamId(9)]],
    ["select organizer_revoke_invitation($1, 'r')", [uid(77)]],
    ["select organizer_grant_access($1, 'user2@umich.edu', 'r')", [EVENT]],
    ["select organizer_revoke_access($1, $2, 'r')", [EVENT, ORGANIZER]],
    ["select organizer_record_export($1, 'roster', 1)", [EVENT]],
  ];

  it.each([
    ["anonymous visitor", null, "aal1"],
    ["participant", PARTICIPANT, "aal2"],
    ["judge", JUDGE, "aal2"],
    ["organizer without MFA", ORGANIZER, "aal1"],
  ] as const)("rejects every action from a %s", async (_label, user, aal) => {
    await addTeam(9, ["mba", "mba", "mba", "mba"]);
    for (const [sql, params] of calls) {
      await expect(as(user, aal, sql, params)).rejects.toThrow(/not_authorized|permission denied/);
    }
    await expect(
      as(user, aal, "select * from organizer_registration_blockers($1)", [teamId(9)])
    ).rejects.toThrow(/permission denied/);
    expect(await audit()).toEqual([]);
    expect((await team(teamId(9))).status).toBe("pending_review");
  });

  it("hides rosters, other roles and the audit log from non-organizers", async () => {
    await setStatus(await addTeam(9, ["mba", "mba", "mba", "mba"]), "register");
    for (const [user, aal] of [
      [PARTICIPANT, "aal2"],
      [JUDGE, "aal2"],
      [ORGANIZER, "aal1"],
    ] as const) {
      expect((await as(user, aal, "select * from audit_events")).rows).toEqual([]);
      expect((await as(user, aal, "select * from team_memberships where user_id <> $1", [user])).rows).toEqual([]);
      expect((await as(user, aal, "select * from role_assignments where user_id <> $1", [user])).rows).toEqual([]);
      expect((await as(user, aal, "select * from profiles where id <> $1", [user])).rows).toEqual([]);
    }
    expect((await organizer("select * from audit_events")).rows).toHaveLength(1);
  });

  it("blocks direct table writes to organizer roles, even by an organizer", async () => {
    await expect(
      organizer("insert into role_assignments (event_id, user_id, role) values ($1, $2, 'organizer')", [
        EVENT,
        PARTICIPANT,
      ])
    ).rejects.toThrow(/row-level security/);
    await organizer("update role_assignments set revoked_at = now() where role = 'organizer'");
    await organizer("delete from role_assignments where role = 'organizer'");
    const res = await db.query("select 1 from role_assignments where role = 'organizer' and revoked_at is null");
    expect(res.rows).toHaveLength(1);
  });

  it("keeps the audit log append-only for organizers", async () => {
    await organizer("select organizer_record_export($1, 'roster', 3)", [EVENT]);
    await organizer("delete from audit_events");
    await organizer("update audit_events set reason = 'x'");
    expect(await audit()).toMatchObject([{ action: "export.roster", reason: null }]);
  });
});

describe("team review and exceptions", () => {
  it("registers eligible teams with sequential numbers and keeps the number afterwards", async () => {
    const a = await addTeam(4, ["mba", "mba", "mba", "mba"]);
    const b = await addTeam(5, ["mba", "mba", "one_year_masters", "one_year_masters"]);
    await setStatus(a, "register");
    await setStatus(b, "register");
    expect(await team(a)).toEqual({ status: "registered", team_number: 1 });
    expect(await team(b)).toEqual({ status: "registered", team_number: 2 });

    await setStatus(a, "return_to_forming", "member swap");
    await setStatus(a, "register");
    expect(await team(a)).toEqual({ status: "registered", team_number: 1 });
  });

  it("counts both MBA tracks when registering teams with master's students", async () => {
    const t = await addTeam(4, ["remote_mba", "weekend_mba", "one_year_masters", "one_year_masters"]);
    await setStatus(t, "register");
    expect(await team(t)).toEqual({ status: "registered", team_number: 1 });
  });

  it.each([
    ["three members", ["mba", "mba", "mba"], true, "team_size"],
    ["an undeclared program", ["mba", "mba", "mba", null], true, "undeclared_program"],
    ["missing agreement", ["mba", "mba", "mba", "mba"], false, "missing_agreement"],
  ] as const)("never overrides %s", async (_label, programs, accept, code) => {
    const t = await addTeam(4, [...programs], accept);
    await expect(setStatus(t, "register", "please", true)).rejects.toThrow(`ineligible:${code}`);
    expect((await team(t)).status).toBe("pending_review");
  });

  it.each([
    ["deadline_passed", "update events set registration_close_at = now() - interval '1 day'", ["mba", "mba", "mba", "mba"]],
    ["capacity", "update events set max_registered_participants = 3", ["mba", "mba", "mba", "mba"]],
    ["registration_closed", "update events set registration_enabled = false", ["mba", "mba", "mba", "mba"]],
    ["registration_not_open", "update events set registration_open_at = now() + interval '1 day'", ["mba", "mba", "mba", "mba"]],
    ["composition", "select 1", ["mba", "one_year_masters", "one_year_masters", "one_year_masters"]],
    ["needs_review", "select 1", ["mba", "mba", "mba", "other_needs_review"]],
  ] as const)("requires an explicit override and reason for %s", async (code, setup, programs) => {
    const t = await addTeam(4, [...programs]);
    await db.exec(setup);
    await expect(setStatus(t, "register")).rejects.toThrow(`override_required:${code}`);
    await expect(setStatus(t, "register", "  ", true)).rejects.toThrow("reason_required");
    expect((await team(t)).status).toBe("pending_review");

    await setStatus(t, "register", "Approved by committee", true);
    expect((await team(t)).status).toBe("registered");
    expect((await audit()).at(-1)).toMatchObject({
      action: "team.register_override",
      actor_user_id: ORGANIZER,
      reason: "Approved by committee",
      metadata: { exceptions: [code] },
    });
  });

  it("counts only registered and locked teams toward capacity", async () => {
    await db.exec("update events set max_registered_participants = 4");
    const a = await addTeam(4, ["mba", "mba", "mba", "mba"]);
    const b = await addTeam(5, ["mba", "mba", "mba", "mba"]);
    await setStatus(a, "register");
    await setStatus(a, "lock");
    await expect(setStatus(b, "register")).rejects.toThrow("override_required:capacity");
  });

  it("enforces status transitions and reasons", async () => {
    const t = await addTeam(4, ["mba", "mba", "mba", "mba"]);
    await expect(setStatus(t, "lock")).rejects.toThrow("invalid_transition");
    await expect(setStatus(t, "withdraw")).rejects.toThrow("reason_required");
    await setStatus(t, "register");
    await setStatus(t, "lock");
    await expect(setStatus(t, "withdraw", "r")).rejects.toThrow("invalid_transition");
    await expect(setStatus(t, "unlock")).rejects.toThrow("reason_required");
    await setStatus(t, "unlock", "captain request");
    await setStatus(t, "withdraw", "dropped out");
    expect((await team(t)).status).toBe("withdrawn");
    expect((await audit()).map((row) => row.action)).toEqual([
      "team.register",
      "team.lock",
      "team.unlock",
      "team.withdraw",
    ]);
  });

  it("revokes a pending invitation once, with a reason", async () => {
    const t = await addTeam(4, ["mba"]);
    const invite = uid(900);
    await db.query(
      `insert into team_invitations (id, event_id, team_id, direction, invitee_email, initiated_by, expires_at)
       values ($1, $2, $3, 'team_invite', 'x@umich.edu', $4, now() + interval '1 day')`,
      [invite, EVENT, t, uid(400)]
    );
    const revoke = (reason: string) => organizer("select organizer_revoke_invitation($1, $2)", [invite, reason]);
    await expect(revoke("")).rejects.toThrow("reason_required");
    await revoke("wrong address");
    await expect(revoke("again")).rejects.toThrow("invitation_not_pending");
    expect(await audit()).toMatchObject([{ action: "invitation.revoke", reason: "wrong address" }]);
  });
});

describe("expired invitations", () => {
  it("can be cleared so the same email can be invited again", async () => {
    const t = await addTeam(4, ["mba"]);
    const insert = (id: string, age: string) =>
      db.query(
        `insert into team_invitations (id, event_id, team_id, direction, invitee_email, initiated_by, created_at, expires_at)
         values ($1, $2, $3, 'team_invite', 'x@umich.edu', $4, now() - $5::interval, now() - $5::interval + interval '1 day')`,
        [id, EVENT, t, uid(400), age]
      );
    await insert(uid(901), "2 days");
    await expect(insert(uid(902), "0")).rejects.toThrow("idx_team_invitations_pending_unique");
    await organizer("select organizer_revoke_invitation($1, 'expired')", [uid(901)]);
    await insert(uid(902), "0");
  });
});

describe("organizer access management", () => {
  const grant = (email: string, reason = "new committee member") =>
    organizer("select organizer_grant_access($1, $2, $3)", [EVENT, email, reason]);
  const revoke = (user: string, reason = "rotated off") =>
    organizer("select organizer_revoke_access($1, $2, $3)", [EVENT, user, reason]);

  it("grants, revokes and re-grants access with audit entries", async () => {
    await expect(grant("nobody@umich.edu")).rejects.toThrow("account_not_found");
    await expect(grant("user2@umich.edu", " ")).rejects.toThrow("reason_required");
    await grant(" User2@umich.edu ");
    await expect(grant("user2@umich.edu")).rejects.toThrow("already_organizer");
    await revoke(PARTICIPANT);
    expect((await as(PARTICIPANT, "aal2", "select * from audit_events")).rows).toEqual([]);
    await grant("user2@umich.edu");
    expect((await audit()).map((row) => row.action)).toEqual([
      "role.grant_organizer",
      "role.revoke_organizer",
      "role.grant_organizer",
    ]);
  });

  it("grants to the current Auth email owner, not a stale profile email", async () => {
    await db.query("update auth.users set email = 'renamed@umich.edu' where id = $1", [PARTICIPANT]);
    await expect(grant("user2@umich.edu")).rejects.toThrow("account_not_found");
    await db.query("update auth.users set email = 'user2@umich.edu' where id = $1", [JUDGE]);
    await grant("user2@umich.edu");
    const res = await db.query<{ user_id: string }>(
      "select user_id from role_assignments where role = 'organizer' and user_id <> $1",
      [ORGANIZER]
    );
    expect(res.rows).toEqual([{ user_id: JUDGE }]);
  });

  it("never removes the last organizer", async () => {
    await expect(revoke(ORGANIZER)).rejects.toThrow("last_organizer");
    await grant("user2@umich.edu");
    await revoke(ORGANIZER);
    await expect(revoke(PARTICIPANT)).rejects.toThrow("not_authorized");
  });
});

describe("registration settings audit", () => {
  it("logs deadline changes but not unrelated event edits", async () => {
    await organizer("update events set slug = 'renamed'");
    expect(await audit()).toEqual([]);
    await organizer("update events set registration_close_at = now() + interval '1 day'");
    expect(await audit()).toMatchObject([
      { action: "event.registration_settings_change", actor_user_id: ORGANIZER },
    ]);
  });
});
