// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  FINALS_WEIGHTS,
  finalsReviewTotal,
  formatCashAmount,
  isGitHubRepoUrl,
  isSafeHttpsUrl,
  rankFinalsTeams,
  type FinalsDeliberationTeam,
} from "@/lib/finals/model";

const mocks = vi.hoisted(() => ({
  requireEventRole: vi.fn(),
  createAdmin: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({ requireEventRole: mocks.requireEventRole }));
vi.mock("@/lib/supabase/admin", () => ({ createServiceRoleSupabaseClient: mocks.createAdmin }));

import { GET, POST } from "@/app/api/finals/[role]/route";

const TEAM_ID = "11111111-1111-4111-8111-111111111111";

function postRequest(role: string, fields: Record<string, string>, origin = "http://localhost:3000") {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  const request = new Request(`http://localhost:3000/api/finals/${role}`, {
    method: "POST",
    headers: { origin, "content-length": "512" },
    body,
  });
  return POST(request, { params: Promise.resolve({ role }) });
}

describe("Finals model & URL validation", () => {
  it("validates HTTPS and GitHub repo URLs without making network calls", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect(isSafeHttpsUrl("https://www.loom.com/share/abc123")).toBe(true);
    expect(isSafeHttpsUrl("http://example.com")).toBe(false);
    expect(isSafeHttpsUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpsUrl("data:text/html,hi")).toBe(false);
    expect(isSafeHttpsUrl("https://user:pass@example.com")).toBe(false);
    expect(isSafeHttpsUrl("https://example.com/has space")).toBe(false);

    expect(isGitHubRepoUrl("https://github.com/ross-tech-club/team-014")).toBe(true);
    expect(isGitHubRepoUrl("https://www.github.com/ross-tech-club/team-014/tree/main")).toBe(true);
    expect(isGitHubRepoUrl("https://gitlab.com/ross-tech-club/team-014")).toBe(false);
    expect(isGitHubRepoUrl("https://github.com/only-owner")).toBe(false);
    expect(isGitHubRepoUrl("http://github.com/ross-tech-club/team-014")).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("computes weighted scores and breaks ties by working prototype then business value", () => {
    expect(FINALS_WEIGHTS.reduce((a, b) => a + b, 0)).toBe(100);
    expect(finalsReviewTotal([...FINALS_WEIGHTS], [5, 4, 3, 4, 5])).toBeCloseTo(86);
    expect(finalsReviewTotal([...FINALS_WEIGHTS], [5, 0, 3, 4, 5])).toBeNull();
    expect(formatCashAmount(250000)).toBe("$2,500");
    expect(formatCashAmount(125050)).toBe("$1,250.50");
    expect(formatCashAmount(null)).toBeNull();

    const makeTeam = (number: number, scores: number[]): FinalsDeliberationTeam => ({
      id: `${number}`,
      number,
      name: `Team ${number}`,
      confirmed: true,
      isFinalist: true,
      schedule: null,
      versions: [],
      gallery: null,
      awards: [],
      reviews: [
        {
          id: `r-${number}`,
          judge_id: "j1",
          email: "j1@example.com",
          state: "assigned",
          due_at: "2027-02-19T12:00:00Z",
          notes: "",
          scores,
          submitted_at: "2027-02-19T11:00:00Z",
          reason: null,
          total: finalsReviewTotal([...FINALS_WEIGHTS], scores),
          eligible: true,
        },
      ],
    });

    // Both score 80.0 with same Working prototype (4), broken by Business value (5 vs 4):
    // [4, 5, 3, 3, 4] -> (120 + 125 + 45 + 45 + 60)/5 = 395/5 = 79.0
    // [4, 4, 5, 3, 4] -> (120 + 100 + 75 + 45 + 60)/5 = 400/5 = 80.0
    // Let's use weights [30,25,15,15,15]:
    // Team 1: [4, 5, 3, 4, 3] -> (120+125+45+60+45)/5 = 395/5 = 79.0 (proto=4, bv=5)
    // Team 2: [4, 4, 5, 4, 3] -> (120+100+75+60+45)/5 = 400/5 = 80.0 -> wait, make both 79.0:
    // Team 1: [4, 5, 2, 4, 4] -> (120+125+30+60+60)/5 = 395/5 = 79.0 (proto=4, bv=5)
    // Wait, 25 vs 15 LCM is 75 (delta +3 in bv = +75, delta -5 in 15-pt criteria = -75):
    // Team 1: [4, 5, 2, 2, 5] -> (120+125+30+30+75)/5 = 380/5 = 76.0 (proto=4, bv=5)
    // Team 2: [4, 2, 5, 4, 5] -> (120+50+75+60+75)/5 = 380/5 = 76.0 (proto=4, bv=2)
    const ranked = rankFinalsTeams([makeTeam(2, [4, 2, 5, 4, 5]), makeTeam(1, [4, 5, 2, 2, 5])]);
    expect(ranked.map((r) => [r.team.number, r.rank, r.tieBreak])).toEqual([
      [1, 1, "broken_by_business_value"],
      [2, 2, "broken_by_business_value"],
    ]);
  });
});

describe("Finals API route authorization, flag gating, and CSV export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_FEATURE_FINALS;
  });

  it("returns 404 without touching auth or Supabase when NEXT_PUBLIC_FEATURE_FINALS is off", async () => {
    const res = await postRequest("participant", { action: "submit_links" });
    expect(res.status).toBe(404);
    expect(mocks.requireEventRole).not.toHaveBeenCalled();
    expect(mocks.createAdmin).not.toHaveBeenCalled();
  });

  it("enforces same-origin, URL scheme validation, and organizer CSV export auditing when enabled", async () => {
    process.env.NEXT_PUBLIC_FEATURE_FINALS = "true";
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
    mocks.createAdmin.mockReturnValue({ rpc });
    mocks.requireEventRole.mockResolvedValue({
      ctx: { userId: "u1", email: "org@umich.edu", mfaLevel: "aal2", roles: ["organizer"], synthetic: false },
      decision: { allowed: true, code: "allowed" },
    });

    const crossOrigin = await postRequest("organizer", { action: "open" }, "https://evil.example");
    expect(crossOrigin.status).toBe(403);

    const badUrl = await postRequest("participant", {
      action: "submit_links",
      repo_url: "javascript:alert(1)",
      walkthrough_url: "https://loom.com/share/123",
      private_repo_confirmed: "yes",
    });
    expect(badUrl.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();

    // CSV export escapes formula cells and audits the export
    rpc.mockImplementation((fn: string) => {
      if (fn === "finals_read") {
        return Promise.resolve({
          data: {
            settings: null,
            rubrics: [],
            judges: [],
            awards: [],
            teams: [
              {
                id: TEAM_ID,
                number: 14,
                name: "=CMD()",
                confirmed: true,
                isFinalist: true,
                schedule: null,
                versions: [],
                reviews: [],
                gallery: null,
                awards: [],
              },
            ],
          },
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    });

    const csvRes = await GET(new Request("http://localhost:3000/api/finals/organizer?export"), {
      params: Promise.resolve({ role: "organizer" }),
    });
    expect(csvRes.status).toBe(200);
    const csv = await csvRes.text();
    expect(csv).toContain("\"'=CMD()\"");
    expect(rpc).toHaveBeenCalledWith("finals_audit_export", expect.objectContaining({ p_user: "u1" }));
  });
});
