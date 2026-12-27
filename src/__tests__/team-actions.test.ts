// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createTeam, inviteByEmail } from "@/lib/teams/actions";
import { sendTeamInviteEmail } from "@/lib/teams/invite-email";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: vi.fn() }));
vi.mock("@/lib/teams/invite-email", () => ({ sendTeamInviteEmail: vi.fn() }));

const teamId = "11111111-1111-4111-8111-111111111111";
const rpc = vi.fn();
const single = vi.fn();
const eq = vi.fn(() => ({ single }));
const select = vi.fn(() => ({ eq }));
const from = vi.fn(() => ({ select }));

function createForm(name: string, emails: string[] = [], discoverable = false) {
  const form = new FormData();
  form.set("name", name);
  emails.forEach((email) => form.append("teammateEmail", email));
  if (discoverable) form.set("discoverable", "on");
  return form;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_FEATURE_REGISTRATION", "true");
  vi.stubEnv("NEXT_PUBLIC_FEATURE_TEAM_DISCOVERY", "true");
  vi.mocked(createServerSupabaseClient).mockResolvedValue(
    { rpc, from } as unknown as Awaited<ReturnType<typeof createServerSupabaseClient>>
  );
  rpc.mockResolvedValue({ data: null, error: null });
  vi.mocked(sendTeamInviteEmail).mockResolvedValue("sent");
});

afterEach(() => vi.unstubAllEnvs());

describe("createTeam", () => {
  it("creates the team first, saves unique nonblank invitations and opts into discovery", async () => {
    rpc.mockResolvedValueOnce({ data: teamId, error: null });
    const form = createForm("  Team Ross  ", [" Alex@UMICH.edu ", " ", "alex@umich.edu", "sam@umich.edu"], true);
    await expect(createTeam(null, form)).resolves.toEqual({
      ok: true,
      teamId,
      message: "Team created. You are the captain. 2 invitations saved in the portal.",
      warnings: [],
    });
    expect(rpc.mock.calls).toEqual([
      ["create_team", { p_event_id: DEFAULT_EVENT_ID, p_name: "Team Ross" }],
      ["invite_to_team", { p_team_id: teamId, p_email: "alex@umich.edu" }],
      ["invite_to_team", { p_team_id: teamId, p_email: "sam@umich.edu" }],
      ["update_team_listing", {
        p_team_id: teamId, p_name: "Team Ross", p_discoverable: true, p_roles_sought: "", p_description: "",
      }],
    ]);
    expect(sendTeamInviteEmail).toHaveBeenNthCalledWith(1, "alex@umich.edu", "Team Ross");
    expect(sendTeamInviteEmail).toHaveBeenNthCalledWith(2, "sam@umich.edu", "Team Ross");
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("allows discovery with three pending invitations because they do not fill accepted seats", async () => {
    rpc.mockResolvedValueOnce({ data: teamId, error: null });
    await createTeam(null, createForm("Team Ross", ["a@umich.edu", "b@umich.edu", "c@umich.edu"], true));
    expect(rpc).toHaveBeenLastCalledWith("update_team_listing", expect.objectContaining({ p_discoverable: true }));
  });

  it("creates a team with just its name", async () => {
    rpc.mockResolvedValueOnce({ data: teamId, error: null });
    await expect(createTeam(null, createForm("Team Ross", ["", " "]))).resolves.toMatchObject({ ok: true, teamId });
    expect(rpc).toHaveBeenCalledOnce();
    expect(sendTeamInviteEmail).not.toHaveBeenCalled();
  });

  it("requires a nonblank team name and enforces the three-teammate limit", async () => {
    await expect(createTeam(null, createForm(" "))).resolves.toMatchObject({ ok: false });
    await expect(createTeam(null, createForm("Team Ross", [
      "a@umich.edu", "b@umich.edu", "c@umich.edu", "d@umich.edu",
    ]))).resolves.toMatchObject({ ok: false, message: "Enter up to three teammate emails." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does not invite anyone when team creation fails", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "Already on a team." } });
    await expect(createTeam(null, createForm("Team Ross", ["a@umich.edu"], true))).resolves.toEqual({
      ok: false, message: "Already on a team.",
    });
    expect(rpc).toHaveBeenCalledOnce();
    expect(sendTeamInviteEmail).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("preserves the team and reports rejected invites separately from delivery problems", async () => {
    rpc.mockResolvedValueOnce({ data: teamId, error: null })
      .mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "That student is already on your team." } });
    vi.mocked(sendTeamInviteEmail).mockResolvedValueOnce("sender-unverified");
    await expect(createTeam(null, createForm("Team Ross", [
      "outside@example.test", "member@umich.edu", "new@umich.edu",
    ]))).resolves.toMatchObject({
      ok: true,
      teamId,
      message: expect.stringContaining("1 invitation saved"),
      warnings: [
        expect.stringContaining("Could not invite outside@example.test"),
        "Could not invite member@umich.edu: That student is already on your team.",
        expect.stringContaining("new@umich.edu: Invitation saved in the portal. Email delivery needs a verified sender domain."),
      ],
    });
    expect(sendTeamInviteEmail).toHaveBeenCalledExactlyOnceWith("new@umich.edu", "Team Ross");
  });
});

describe("inviteByEmail", () => {
  function inviteForm(email: string) {
    const form = new FormData();
    form.set("teamId", teamId);
    form.set("email", email);
    return form;
  }

  it("saves the invite, looks up the team name, and reports portal-only delivery", async () => {
    single.mockResolvedValue({ data: { name: "Team Ross" }, error: null });
    vi.mocked(sendTeamInviteEmail).mockResolvedValueOnce("unconfigured");
    await expect(inviteByEmail(null, inviteForm(" ALEX@UMICH.EDU "))).resolves.toMatchObject({
      ok: true, message: expect.stringContaining("Invitation saved in the portal. Email delivery is not configured."),
    });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("invite_to_team", { p_team_id: teamId, p_email: "alex@umich.edu" });
    expect(from).toHaveBeenCalledWith("teams");
    expect(eq).toHaveBeenCalledWith("id", teamId);
    expect(sendTeamInviteEmail).toHaveBeenCalledExactlyOnceWith("alex@umich.edu", "Team Ross");
  });

  it("does not send email if saving the invitation fails", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "This team is already full." } });
    await expect(inviteByEmail(null, inviteForm("alex@umich.edu"))).resolves.toEqual({
      ok: false, message: "This team is already full.",
    });
    expect(from).not.toHaveBeenCalled();
    expect(sendTeamInviteEmail).not.toHaveBeenCalled();
  });
});
