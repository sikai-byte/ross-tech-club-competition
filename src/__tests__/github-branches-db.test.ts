// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { GithubBranchesManageData, ParticipantTeamBranch } from "@/lib/github/model";

const event = "20270000-0000-4000-8000-000000000001";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const organizer = id(1);
const alice = id(2);
const bob = id(3);
const aliceTeam = id(11);
const bobTeam = id(12);
let db: PGlite;

beforeAll(async () => {
  db = new PGlite({ extensions: { citext, pgcrypto } });
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    create function auth.role() returns text language sql stable as $$ select null::text $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  `);
  const migrations = path.resolve(__dirname, "../../supabase/migrations");
  for (const file of readdirSync(migrations).sort()) {
    await db.exec(readFileSync(path.join(migrations, file), "utf8"));
  }
  for (const [user, role] of [[organizer, "organizer"], [alice, "participant"], [bob, "participant"],
    ...[21, 22, 23, 24, 25, 26].map((number) => [id(number), "participant"])] as [string, string][]) {
    const email = `${user}@example.org`;
    await db.query("insert into auth.users values ($1, $2)", [user, email]);
    await db.query("insert into public.profiles (id, email, full_name) values ($1, $2, 'Test User')", [user, email]);
    await db.query("insert into public.role_assignments (event_id, user_id, role) values ($1, $2, $3)", [event, user, role]);
  }
  for (const [team, roster, number] of [[aliceTeam, [alice, id(21), id(22), id(23)], 1],
    [bobTeam, [bob, id(24), id(25), id(26)], 2]] as const) {
    await db.transaction(async (tx) => {
      await tx.query(`insert into public.teams (id, event_id, team_number, name, status, created_by)
        values ($1, $2, $3, 'Test Team', 'registered', $4)`, [team, event, number, roster[0]]);
      for (const [index, user] of roster.entries()) {
        await tx.query(`insert into public.team_memberships (event_id, team_id, user_id, member_role)
          values ($1, $2, $3, $4)`, [event, team, user, index === 0 ? "captain" : "member"]);
      }
    });
  }
}, 60_000);
afterAll(async () => db?.close());

function asRole<T>(role: "service_role" | "anon" | "authenticated", sql: string, values: unknown[] = []) {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}`);
    return tx.query<T>(sql, values);
  });
}

async function rpc<T>(name: string, actor: string | null, aal: string | null, ...args: unknown[]) {
  const values = [event, actor, aal, ...args];
  const params = values.map((_, i) => `$${i + 1}`).join(", ");
  const result = await asRole<{ data: T }>("service_role", `select public.${name}(${params}) as data`, values);
  return result.rows[0]!.data;
}

const manage = () => rpc<GithubBranchesManageData>("github_branches_read", organizer, "aal2", true);
const read = (actor: string | null) => rpc<{ team_branch: ParticipantTeamBranch | null }>("github_branches_read", actor, "aal1");
const configure = ["Acme", "Submissions", "main", "team-"];
const provision = (team: string, branch: string, status = "provisioned", ...repo: string[]) =>
  rpc("github_branch_record_provision", organizer, "aal2", team, branch, "main", "fixture-sha", status, null, ...repo);
const release = (team?: string) =>
  rpc<{ released_count: number }>("github_branches_release", organizer, "aal2", team ?? null);

it("forces RLS and denies direct client table and RPC access", async () => {
  const res = await db.query<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>(
    "select relrowsecurity, relforcerowsecurity from pg_class where relname in ('github_submission_repos', 'team_github_branches')"
  );
  expect(res.rows).toEqual(Array(2).fill({ relrowsecurity: true, relforcerowsecurity: true }));
  for (const role of ["anon", "authenticated"] as const) {
    for (const table of ["github_submission_repos", "team_github_branches"]) {
      await expect(asRole(role, `select * from public.${table}`)).rejects.toMatchObject({ code: "42501" });
    }
    await expect(asRole(role, "select public.github_branches_read($1,$2,'aal2',true)", [event, organizer]))
      .rejects.toMatchObject({ code: "42501" });
  }
});

it("requires an active aal2 organizer for all manage operations", async () => {
  for (const [user, aal] of [[organizer, "aal1"], [alice, "aal2"], [organizer, null]] as const) {
    for (const [name, args] of [
      ["github_branches_read", [true]],
      ["github_repo_configure", configure],
      ["github_branch_record_provision", [aliceTeam, "team-01", "main", "fixture-sha", "provisioned"]],
      ["github_branches_release", []],
    ] as const) {
      await expect(rpc(name, user, aal, ...args)).rejects.toMatchObject({ code: "42501" });
    }
  }
});

it("releases only provisioned branches after both gates and scopes participant reads to their accepted team", async () => {
  expect(await manage()).toMatchObject({
    repo: null, gates: { kickoff_locked: false, prompt_released: false },
    teams: [{ team_id: aliceTeam, branch: null }, { team_id: bobTeam, branch: null }],
  });
  await expect(rpc("github_repo_configure", organizer, "aal2", "Acme", "Submissions", "bad..ref", "team-"))
    .rejects.toMatchObject({ code: "23514" });
  await rpc("github_repo_configure", organizer, "aal2", ...configure);
  await expect(provision(id(99), "team-99")).rejects.toMatchObject({ code: "PT409" });
  await db.query("update public.github_submission_repos set repo_name = 'Replacement' where event_id = $1", [event]);
  await expect(provision(aliceTeam, "team-01", "provisioned", "Acme", "Submissions"))
    .rejects.toMatchObject({ code: "PT409", message: "The shared repository changed during provisioning." });
  expect((await manage()).teams).toEqual(expect.arrayContaining([expect.objectContaining({ team_id: aliceTeam, branch: null })]));
  await db.query("update public.github_submission_repos set repo_name = 'Submissions' where event_id = $1", [event]);
  await provision(aliceTeam, "team-01", "provisioned", "acme", "Submissions");
  await provision(bobTeam, "team-02", "failed");
  expect(await read(alice)).toEqual({ team_branch: null });
  await expect(release()).rejects.toMatchObject({ code: "PT409" });

  await rpc("kickoff_mutate", organizer, "aal2", "upload", {
    kind: "case_packet", audience: "registered_teams", title: "Prompt", filename: "prompt.txt", content: "Zml4dHVyZQ==",
  });
  const prompt = await db.query<{ id: string }>("select id from public.kickoff_materials where event_id = $1", [event]);
  await rpc("kickoff_mutate", organizer, "aal2", "publish", { id: prompt.rows[0]!.id });
  expect((await manage()).gates).toMatchObject({ kickoff_locked: false, prompt_released: true });
  await expect(release()).rejects.toMatchObject({ code: "PT409" });
  await rpc("kickoff_mutate", organizer, "aal2", "archive", { id: prompt.rows[0]!.id });
  await rpc("kickoff_mutate", organizer, "aal2", "lock", { reason: "Team formation is complete." });
  expect((await manage()).gates).toMatchObject({ kickoff_locked: true, prompt_released: false });
  await expect(release()).rejects.toMatchObject({ code: "PT409" });
  await rpc("kickoff_mutate", organizer, "aal2", "upload", {
    kind: "case_packet", audience: "registered_teams", title: "Prompt v2", filename: "prompt.txt", content: "Zml4dHVyZQ==",
  });
  const replacement = await db.query<{ id: string }>("select id from public.kickoff_materials where event_id = $1 and version = 2", [event]);
  await rpc("kickoff_mutate", organizer, "aal2", "publish", { id: replacement.rows[0]!.id });

  expect(await release(aliceTeam)).toEqual({ released_count: 1 });
  expect(await read(null)).toEqual({ team_branch: null });
  expect(await read(bob)).toEqual({ team_branch: null });
  expect(await read(alice)).toEqual({ team_branch: {
    repo_owner: "Acme", repo_name: "Submissions", repo_url: "https://github.com/Acme/Submissions",
    branch_name: "team-01", branch_url: "https://github.com/Acme/Submissions/tree/team-01",
    base_branch: "main", released_at: expect.any(String),
  } });
  await provision(bobTeam, "team-02");
  expect(await release()).toEqual({ released_count: 1 });
  expect((await read(bob)).team_branch?.branch_name).toBe("team-02");
  expect((await read(alice)).team_branch?.branch_name).toBe("team-01");
  expect((await manage()).repo?.branches_released_at).toEqual(expect.any(String));
  const audit = await db.query<{ action: string; actor_user_id: string }>(
    "select action, actor_user_id from public.audit_events where event_id = $1 and action like 'github_%' order by created_at",
    [event]
  );
  expect(audit.rows).toEqual([
    "github_repo_configured", "github_branch_provisioned", "github_branch_provision_failed",
    "github_branches_released", "github_branch_provisioned", "github_branches_released",
  ].map((action) => ({ action, actor_user_id: organizer })));
});
