// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/resources/[id]/download/route";
import { POST } from "@/app/api/organizer/kickoff/route";
import { AccessDevin } from "@/components/teams/access-devin";
import { parseEasternRelease, participantProgram, type KickoffTeam } from "@/lib/kickoff/model";
import type { AuthenticatedContext } from "@/lib/auth/session";

const session = vi.hoisted(() => ({ ctx: null as AuthenticatedContext | null, rpc: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createServiceRoleSupabaseClient: () => ({ rpc: session.rpc }),
}));
vi.mock("@/lib/supabase/server", () => ({
  isServerSupabaseConfigured: () => true,
  createServerSupabaseClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: session.ctx && { id: session.ctx.userId, email: session.ctx.email } } }),
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: session.ctx?.mfaLevel } }) },
    },
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        is: async () => ({ data: session.ctx?.roles.map((role) => ({ role })) ?? [] }),
      };
      return query;
    },
  }),
}));

const id = "00000000-0000-4000-8000-000000000001";
const organizer: AuthenticatedContext = { userId: id, email: "reviewer@umich.edu", roles: ["organizer"], mfaLevel: "aal2" };
const download = () => GET(new Request(`http://test/resources/${id}/download`), { params: Promise.resolve({ id }) });
function mutation(values: Record<string, string | File>, origin = "http://test") {
  const form = new FormData();
  for (const [key, value] of Object.entries(values)) form.set(key, value);
  return POST(new Request("http://test/api/organizer/kickoff", {
    method: "POST", body: form, headers: { origin, "content-length": "1024" },
  }));
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_FEATURE_RESOURCES", "true");
  session.ctx = null;
  session.rpc.mockReset().mockResolvedValue({ data: null, error: null });
});
afterEach(() => vi.unstubAllEnvs());

describe("kickoff application entry points", () => {
  it("rejects direct release, onboarding and download requests without touching Supabase when the flag is off", async () => {
    vi.stubEnv("NEXT_PUBLIC_FEATURE_RESOURCES", "false");
    session.ctx = organizer;
    const { default: Resources } = await import("@/app/resources/page");
    const { default: Kickoff } = await import("@/app/organizer/(dashboard)/kickoff/page");
    await expect(Resources()).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    await expect(Kickoff({ searchParams: Promise.resolve({}) })).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    expect((await mutation({ operation: "devin_publish" })).status).toBe(404);
    expect((await mutation({ operation: "publish", id })).status).toBe(404);
    expect((await download()).status).toBe(404);
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it.each([
    [null, 401],
    [{ ...organizer, roles: ["participant"] }, 403],
    [{ ...organizer, roles: ["judge"] }, 403],
    [{ ...organizer, mfaLevel: "aal1" }, 403],
  ] as [AuthenticatedContext | null, number][])("rejects unauthorized organizer mutations (%#)", async (ctx, status) => {
    session.ctx = ctx;
    expect((await mutation({ operation: "devin_status", id, status: "active" })).status).toBe(status);
    expect((await mutation({ operation: "lock", reason: "Kickoff", confirm: "on" })).status).toBe(status);
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it("rejects cross-origin and invalid submissions, and uses only verified identity on publish and provisioning", async () => {
    session.ctx = organizer;
    expect((await mutation({ operation: "devin_publish" }, "https://foreign.example")).status).toBe(403);
    expect((await mutation({ operation: "devin_status", id, status: "confirmed" })).headers.get("location")).toContain("error=input");
    expect((await mutation({ operation: "onboarding", instructions: "Read", acceptable_use: "Safe",
      office_hours: "", access_url: "javascript:alert(1)", office_hours_url: "" })).headers.get("location")).toContain("error=onboarding");
    expect(session.rpc).not.toHaveBeenCalled();
    expect((await mutation({ operation: "devin_publish", p_user: "spoofed" })).headers.get("location")).toContain("saved=devin_publish");
    expect(session.rpc).toHaveBeenLastCalledWith("kickoff_mutate", expect.objectContaining({
      p_user: organizer.userId, p_aal: "aal2", p_action: "devin_publish", p_input: {},
    }));
    expect((await mutation({ operation: "devin_status", id, status: "active" })).status).toBe(303);
    expect(session.rpc).toHaveBeenLastCalledWith("kickoff_mutate", expect.objectContaining({
      p_action: "devin_status", p_input: { id, status: "active" },
    }));
  });

  it("requires the synthetic-data confirmation and never accepts a public full dataset", async () => {
    session.ctx = organizer;
    const file = new File(["id\n1"], "sample.csv");
    const fields = { operation: "upload", title: "Sample", kind: "sample_dataset", audience: "public", update_note: "", file };
    expect((await mutation(fields)).headers.get("location")).toContain("error=upload");
    expect((await mutation({ ...fields, kind: "full_dataset", synthetic: "on" })).headers.get("location")).toContain("error=upload");
    expect(session.rpc).not.toHaveBeenCalled();
    expect((await mutation({ ...fields, synthetic: "on" })).headers.get("location")).toContain("saved=upload");
    expect(session.rpc).toHaveBeenLastCalledWith("kickoff_mutate", expect.objectContaining({
      p_input: expect.objectContaining({ content: Buffer.from("id\n1").toString("base64"), filename: "sample.csv" }),
    }));
  });

  it("supplies the authenticated actor to the download check and only returns uncacheable attachments", async () => {
    expect((await download()).status).toBe(404);
    expect(session.rpc).toHaveBeenLastCalledWith("kickoff_download", expect.objectContaining({ p_user: null, p_material: id }));
    session.ctx = { ...organizer, roles: ["participant"] };
    session.rpc.mockResolvedValueOnce({ data: { filename: 'bad"file.csv', content: Buffer.from("synthetic").toString("base64") } });
    const response = await download();
    expect(session.rpc).toHaveBeenLastCalledWith("kickoff_download", expect.objectContaining({ p_user: id }));
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="bad_file.csv"');
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await response.text()).toBe("synthetic");
  });
});

it("translates Eastern times to explicit UTC and rejects DST gaps and ambiguity", () => {
  expect(parseEasternRelease("2027-01-22T15:00")).toBe("2027-01-22T20:00:00.000Z");
  expect(parseEasternRelease("2027-07-22T15:00")).toBe("2027-07-22T19:00:00.000Z");
  expect(parseEasternRelease("2027-03-14T02:30")).toBeNull();
  expect(parseEasternRelease("2027-11-07T01:30")).toBeNull();
  expect(parseEasternRelease("2027-02-30T15:00")).toBeNull();
});

it("preserves specific Ross degree labels in the confirmed roster", () => {
  const label = (program_category: KickoffTeam["members"][number]["program_category"], program_detail: string | null = null) =>
    participantProgram({ id, name: "Participant", program_category, program_detail });
  expect(label("mba")).toBe("Full-Time MBA");
  expect(label("remote_mba")).toBe("Remote MBA");
  expect(label("weekend_mba")).toBe("Weekend MBA");
  for (const degree of ["Master of Management (MM)", "Master of Accounting (MAcc)",
    "Master of Supply Chain Management (MSCM)", "Master of Business Analytics (MBAn)"]) {
    expect(label("one_year_masters", degree)).toBe(degree);
  }
  expect(label("other_needs_review")).toBe("Program not listed");
});

it("renders Access Devin instructions, policy, office hours and individual status", () => {
  const html = renderToStaticMarkup(<AccessDevin status="invited" onboarding={{
    instructions: "Check your student inbox", access_url: "https://example.org/start",
    acceptable_use: "Use synthetic data only", office_hours: "Tuesdays at 3pm",
    office_hours_url: "https://example.org/office", updated_at: "2027-01-22T20:00:00Z", release_at: "2027-01-22T20:00:00Z",
  }} />);
  for (const text of ["Access Devin", "Invited", "Check your student inbox", "Use synthetic data only", "Tuesdays at 3pm"]) {
    expect(html).toContain(text);
  }
});
