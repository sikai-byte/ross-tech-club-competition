import { randomUUID } from "crypto";
import EmbeddedPostgres from "embedded-postgres";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "fs";
import { createServer } from "net";
import { tmpdir } from "os";
import path from "path";
import { Pool, type PoolClient } from "pg";
import type { ProgramCategory, RoleType } from "@/lib/domain/types";

export const EVENT_ID = "20270000-0000-4000-8000-000000000001";

/** The parts of a Supabase database that the repository migrations depend on. */
const SUPABASE_SHIM = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as
    $$ select (auth.jwt() ->> 'sub')::uuid $$;
  create function auth.role() returns text language sql stable as
    $$ select auth.jwt() ->> 'role' $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on all functions in schema auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export interface Student {
  id: string;
  email: string;
  aal: "aal1" | "aal2";
}

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

/** A real PostgreSQL 15 server with the repository migrations applied. */
export async function startTeamDatabase(options?: { storage?: boolean }) {
  const dir = mkdtempSync(path.join(tmpdir(), "team-db-"));
  const port = await freePort();
  const server = new EmbeddedPostgres({
    databaseDir: dir,
    port,
    user: "postgres",
    password: "postgres",
    persistent: false,
    onLog: () => {},
    onError: () => {},
  });
  await server.initialise();
  await server.start();

  const pool = new Pool({
    host: "localhost",
    port,
    user: "postgres",
    password: "postgres",
    database: "postgres",
    max: 20,
  });
  // Sockets can still be closing when stop() shuts the server down.
  pool.on("error", () => {});
  await pool.query(SUPABASE_SHIM);
  if (options?.storage) await pool.query(`
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean,
      file_size_limit integer, allowed_mime_types text[]);
    create table storage.objects (bucket_id text references storage.buckets(id), name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated, service_role;
    grant select, insert on storage.objects to anon, authenticated, service_role;
    create policy test_permissive on storage.objects for all to anon, authenticated
      using (true) with check (true);
  `);
  const migrations = path.resolve(__dirname, "../../../supabase/migrations");
  for (const file of readdirSync(migrations).sort()) {
    await pool.query(readFileSync(path.join(migrations, file), "utf8"));
  }
  let sequence = 0;

  /** Superuser access for arranging fixtures and inspecting results. */
  async function sql<T = Record<string, unknown>>(query: string, params: unknown[] = []) {
    return (await pool.query(query, params)).rows as T[];
  }

  async function transactionAs<T>(
    user: Student | null,
    run: (client: PoolClient) => Promise<T>,
    service = false,
  ) {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query(`set local role ${service ? "service_role" : user ? "authenticated" : "anon"}`);
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        user
          ? JSON.stringify({
              sub: user.id,
              email: user.email,
              aal: user.aal,
              role: "authenticated",
            })
          : service ? '{"role":"service_role"}' : "",
      ]);
      const result = await run(client);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  /** Runs one statement as PostgREST would for this signed-in user (RLS applies). */
  async function as<T = Record<string, unknown>>(
    user: Student | null,
    query: string,
    params: unknown[] = [],
    service = false,
  ) {
    return transactionAs(user, async (client) => (await client.query(query, params)).rows as T[], service);
  }

  async function rpc<T = unknown>(user: Student | null, fn: string, ...args: unknown[]) {
    const placeholders = args.map((_, i) => `$${i + 1}`).join(", ");
    const [row] = await as<{ result: T }>(
      user,
      `select public.${fn}(${placeholders}) as result`,
      args
    );
    return row!.result;
  }

  async function serviceRpc<T = unknown>(fn: string, ...args: unknown[]) {
    const placeholders = args.map((_, i) => `$${i + 1}`).join(", ");
    const [row] = await as<{ result: T }>(null, `select public.${fn}(${placeholders}) as result`, args, true);
    return row!.result;
  }

  /** A clean published event with registration open and an approved binding agreement. */
  async function reset() {
    await pool.query("truncate public.events, public.audit_events, auth.users cascade");
    await sql(
      `insert into public.events (id, slug, name, term_label, tagline, hero_summary, status,
         registration_enabled, registration_close_at)
       values ($1, 'test-2027', 'Test', 'W', 't', 'h', 'published', true, now() + interval '1 day')`,
      [EVENT_ID]
    );
    await sql(
      `insert into public.agreements (event_id, version, title, body_markdown, is_binding, publication_status)
       values ($1, '1.0', 'Agreement', 'Terms', true, 'approved')`,
      [EVENT_ID]
    );
  }

  async function student(
    options: {
      program?: ProgramCategory | null;
      agreed?: boolean;
      role?: RoleType;
      aal?: "aal1" | "aal2";
      name?: string;
    } = {}
  ): Promise<Student> {
    const { program = "mba", role = "participant", aal = "aal1" } = options;
    const { agreed = role === "participant" } = options;
    const id = randomUUID();
    const n = ++sequence;
    const email = `student${n}.synth@umich.edu`;
    await sql("insert into auth.users (id) values ($1)", [id]);
    await sql(
      "insert into public.profiles (id, email, full_name, program_category) values ($1, $2, $3, $4)",
      [id, email, options.name ?? `Student ${n} (Synthetic)`, program]
    );
    await sql("insert into public.role_assignments (event_id, user_id, role) values ($1, $2, $3)", [
      EVENT_ID,
      id,
      role,
    ]);
    if (agreed) await accept({ id, email, aal });
    return { id, email, aal };
  }

  async function accept(user: Student) {
    await as(
      user,
      `insert into public.agreement_acceptances (event_id, agreement_id, user_id)
       select event_id, id, $1 from public.agreements where is_binding`,
      [user.id]
    );
  }

  async function invite(captain: Student, teamId: string, invitee: Student) {
    await rpc(captain, "invite_to_team", teamId, invitee.email, null);
    const [row] = await sql<{ id: string }>(
      "select id from public.team_invitations where team_id = $1 and invitee_email = $2 and status = 'pending'",
      [teamId, invitee.email]
    );
    return row!.id;
  }

  /** Builds a team through the real captain/invitee actions; the first program is the captain. */
  async function team(
    programs: (ProgramCategory | null)[],
    options: { agreed?: boolean[]; name?: string } = {}
  ) {
    const members: Student[] = [];
    for (const [i, program] of programs.entries()) {
      members.push(await student({ program, agreed: options.agreed?.[i] ?? true }));
    }
    const [captain, ...others] = members as [Student, ...Student[]];
    const id = await rpc<string>(captain, "create_team", EVENT_ID, options.name ?? "Team");
    for (const member of others) {
      await rpc(member, "respond_to_invitation", await invite(captain, id, member), true);
    }
    return { id, captain, others, members };
  }

  async function teamRow(teamId: string) {
    const [row] = await sql<{
      status: string;
      team_number: number | null;
      waitlisted_at: Date | null;
      size: number;
    }>(
      `select t.status, t.team_number, t.waitlisted_at,
         (select count(*)::int from public.team_memberships m
           where m.team_id = t.id and m.status = 'accepted') as size
       from public.teams t where t.id = $1`,
      [teamId]
    );
    return row!;
  }

  async function stop() {
    await pool.end();
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  }

  return { sql, as, transactionAs, rpc, serviceRpc, reset, student, accept, invite, team, teamRow, stop };
}

export type TeamDatabase = Awaited<ReturnType<typeof startTeamDatabase>>;
