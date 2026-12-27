// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buildHandoffCsv, closeoutCsvCell, type CloseoutState } from "@/lib/closeout/model";
import { evaluateRoleAccess } from "@/lib/auth/policy";
import type { RoleType } from "@/lib/domain/types";

const mocks = vi.hoisted(() => ({
  role: vi.fn(), admin: vi.fn(), rpc: vi.fn(), updateSession: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({ requireEventRole: mocks.role }));
vi.mock("@/lib/supabase/admin", () => ({ createServiceRoleSupabaseClient: mocks.admin }));
vi.mock("@/lib/supabase/middleware", () => ({ updateSession: mocks.updateSession }));

import { GET, POST } from "@/app/api/closeout/[role]/route";
import { GET as health } from "@/app/api/health/route";
import { middleware } from "@/middleware";

const baseUrl = "http://localhost:3000";
const roleParam = (role = "organizer") => ({ params: Promise.resolve({ role }) });
const team = "11111111-1111-4111-8111-111111111111";
const empty: CloseoutState = {
  settings: null, teams: [], handoff_items: [], showcase_entries: [], rollover_events: [], audit_summary: [],
};

const post = (fields: Record<string, string>, origin = baseUrl) => {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return POST(new Request(`${baseUrl}/api/closeout/organizer`, {
    method: "POST", headers: { origin, "content-length": "512" }, body,
  }), roleParam());
};
const download = (format = "handoff_csv") =>
  GET(new Request(`${baseUrl}/api/closeout/organizer?export=${format}`), roleParam());

function actor(roles: RoleType[] = ["organizer"], level: "aal1" | "aal2" = "aal2", signedIn = true) {
  mocks.role.mockResolvedValue({
    ctx: signedIn ? { userId: "resolved-organizer", roles, mfaLevel: level } : null,
    decision: evaluateRoleAccess({ isAuthenticated: signedIn, activeRoles: roles, mfaLevel: level, requiredRole: "organizer" }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_FEATURE_CLOSEOUT", "true");
  actor();
  mocks.admin.mockReturnValue({ rpc: mocks.rpc });
  mocks.rpc.mockResolvedValue({ data: null, error: null });
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("reports the flag in health and blocks off-state pages and APIs before auth", async () => {
  vi.stubEnv("NEXT_PUBLIC_FEATURE_CLOSEOUT", undefined);
  expect((await (await health()).json()).features.closeoutWorkflowEnabled).toBe(false);
  for (const path of ["/organizer/closeout", "/showcase", "/api/closeout/organizer"]) {
    expect((await middleware(new NextRequest(baseUrl + path))).status).toBe(404);
  }
  expect((await download()).status).toBe(404);
  expect((await post({ action: "save_settings" })).status).toBe(404);
  expect(mocks.updateSession).not.toHaveBeenCalled();
  expect(mocks.role).not.toHaveBeenCalled();
  expect(mocks.admin).not.toHaveBeenCalled();
  vi.stubEnv("NEXT_PUBLIC_FEATURE_CLOSEOUT", "true");
  expect((await (await health()).json()).features.closeoutWorkflowEnabled).toBe(true);
});

it("requires a real MFA organizer and rejects a wrong role or cross-origin POST", async () => {
  actor([], "aal1", false);
  expect((await download()).status).toBe(401);
  actor(["organizer"], "aal1");
  expect((await post({ action: "save_settings" })).status).toBe(403);
  actor(["participant"]);
  expect((await download()).status).toBe(403);
  expect((await GET(new Request(baseUrl), roleParam("participant"))).status).toBe(404);
  expect(mocks.admin).not.toHaveBeenCalled();
  actor();
  expect((await post({ action: "save_settings" }, "https://unrelated.example")).status).toBe(403);
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("validates URLs locally and dispatches writes with server-derived context", async () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  for (const url of ["http://example.com", "javascript:alert(1)", "https://foo:bar@example.com", "https://example.com/a b"]) {
    expect((await post({ action: "save_settings", survey_url: url })).status).toBe(400);
  }
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect((await post({ action: "save_settings", survey_url: "https://example.com/survey" })).status).toBe(200);
  expect(mocks.rpc).toHaveBeenCalledWith("closeout_save_settings", expect.objectContaining({
    p_user: "resolved-organizer", p_aal: "aal2",
    p_input: expect.objectContaining({ survey_url: "https://example.com/survey", survey_published: false }),
  }));
  expect((await post({ action: "upsert_showcase", team, product_title: "Prototype" })).status).toBe(200);
  expect(mocks.rpc).toHaveBeenLastCalledWith("closeout_upsert_showcase_entry", expect.objectContaining({ p_team_id: team }));
  expect((await post({ action: "record_pii_purge" })).status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});

it("audits both exports before release, omits PII and fails closed on audit errors", async () => {
  expect(closeoutCsvCell(' =1,"value"')).toBe('"\' =1,""value"""');
  expect(closeoutCsvCell("\rvalue")).toBe('"\'\rvalue"');
  expect(buildHandoffCsv(empty).trim().split("\r\n")).toHaveLength(1);
  const populated = {
    ...empty,
    teams: [{ id: team, team_number: 12, team_name: "student@example.com", showcase_eligible: true }],
    handoff_items: [{
      team_id: team, team_consent_verified: true, team_consent_note: "student@example.com",
      security_review_passed: true, security_review_note: "Private review notes", agreement_scope_verified: true,
      sponsor_repo_access_approved: true, sponsor_repo_access_scope: "sponsor_read_only",
      public_repo_visibility_approved: false, public_repo_url: "https://example.com/private", handoff_notes: "123-456-7890",
    }],
  };
  mocks.rpc.mockImplementation(async (name: string) => ({
    data: name === "closeout_organizer_state" ? populated : null, error: null,
  }));
  for (const format of ["handoff_csv", "archive_json"]) {
    const response = await download(format);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toMatch(/attachment/);
    expect(mocks.rpc).toHaveBeenLastCalledWith("closeout_log_export", expect.objectContaining({ p_export_type: format }));
    const body = await response.text();
    expect(body).toContain("sponsor_read_only");
    expect(body).not.toMatch(/student@example|private|123-456-7890/i);
  }
  expect((await download("other")).status).toBe(400);
  mocks.rpc.mockImplementation(async (name: string) => name === "closeout_organizer_state"
    ? { data: populated, error: null } : { data: null, error: { code: "other" } });
  const failed = await download();
  expect(failed.status).toBe(500);
  expect(failed.headers.has("content-disposition")).toBe(false);
});
