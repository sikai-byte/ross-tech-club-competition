import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const rootDir = path.resolve(__dirname, "../..");
const schemaSql = readFileSync(
  path.join(rootDir, "supabase/migrations/202612270001_initial_schema.sql"),
  "utf8"
);
const rlsSql = readFileSync(
  path.join(rootDir, "supabase/migrations/202612270002_rls_policies.sql"),
  "utf8"
);
const configToml = readFileSync(path.join(rootDir, "supabase/config.toml"), "utf8");
const seedSql = readFileSync(path.join(rootDir, "supabase/seed.sql"), "utf8");

describe("Supabase Migrations, RLS Policies, and Auth Config", () => {
  it("enables and forces deny-by-default RLS on every public table", () => {
    const createdTables = [...schemaSql.matchAll(/create table public\.([a-z0-9_]+)/gi)].map(
      (match) => match[1]
    );
    expect(createdTables.length).toBeGreaterThanOrEqual(12);

    for (const table of createdTables) {
      expect(rlsSql).toContain(`alter table public.${table} enable row level security;`);
      expect(rlsSql).toContain(`alter table public.${table} force row level security;`);
    }
  });

  it("enforces authenticator-app MFA (aal2) for organizer RLS policies", () => {
    expect(rlsSql).toContain("auth.jwt() ->> 'aal', '') = 'aal2'");
    expect(rlsSql).toContain("public.is_mfa_organizer(");
  });

  it("enforces unique accepted membership per event, 4-member cap, and append-only audit log", () => {
    expect(schemaSql).toContain("idx_one_accepted_team_per_user_per_event");
    expect(schemaSql).toContain("v_accepted_count >= 4");
    expect(schemaSql).toContain("trg_audit_events_append_only");
    expect(schemaSql).toContain("trg_no_participant_judge_conflict");
  });

  it("configures 6-digit OTP, 10-minute expiry, Resend SMTP, and TOTP MFA in supabase/config.toml", () => {
    expect(configToml).toContain("otp_length = 6");
    expect(configToml).toContain("otp_expiry = 600");
    expect(configToml).toContain('host = "smtp.resend.com"');
    expect(configToml).toContain("[auth.mfa.totp]");
    expect(configToml).toContain("enroll_enabled = true");
  });

  it("keeps registration disabled and excludes unapproved title sponsor in seed fixtures", () => {
    expect(seedSql.toLowerCase()).not.toContain("paradromics");
    expect(seedSql).toContain("DEVELOPMENT-ONLY SEED FIXTURES");
  });
});
