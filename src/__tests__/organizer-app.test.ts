// @vitest-environment node
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MfaLevel, RoleType } from "@/lib/domain/types";
import type { OrganizerSnapshot } from "@/lib/organizer/data";
import { buildExportRows, toCsv } from "@/lib/organizer/export";
import { buildOverview, buildRoster, buildTeams, filterRoster } from "@/lib/organizer/roster";

const session = vi.hoisted(() => ({
  ctx: null as null | { userId: string; email: string; roles: string[]; mfaLevel: string },
  rpc: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: session.ctx && { id: session.ctx.userId, email: session.ctx.email } },
        error: null,
      }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel: session.ctx?.mfaLevel },
        }),
      },
    },
    rpc: session.rpc,
    from: (table: string) => {
      if (table !== "role_assignments") return session.from(table);
      const query = {
        select: () => query,
        eq: () => query,
        is: async () => ({ data: (session.ctx?.roles ?? []).map((role) => ({ role })) }),
        order: () => ({ range: async () => ({ data: [], error: null }) }),
      };
      return query;
    },
  }),
}));

const pathname = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  usePathname: pathname,
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const signIn = (roles: RoleType[], mfaLevel: MfaLevel) => {
  session.ctx = { userId: "u1", email: "u1@umich.edu", roles, mfaLevel };
};

const form = (values: Record<string, string>) => {
  const data = new FormData();
  Object.entries(values).forEach(([key, value]) => data.set(key, value));
  return data;
};

const UUID = "00000000-0000-4000-8000-000000000001";

beforeEach(() => {
  session.ctx = null;
  session.rpc.mockReset().mockResolvedValue({ error: null });
  session.from.mockReset();
});

const DENIED = [
  ["signed-out visitor", null, 401, "/auth/sign-in"],
  ["participant", [["participant"], "aal2"], 403, "/dashboard"],
  ["judge", [["judge"], "aal2"], 403, "/dashboard"],
  ["organizer without MFA", [["organizer"], "aal1"], 403, "/organizer/mfa"],
] as const;

describe.each(DENIED)("%s", (_label, who, status, location) => {
  beforeEach(() => {
    if (who) signIn([...who[0]], who[1]);
  });

  it.each(["roster", "cognition_provisioning"])("cannot export %s", async (kind) => {
    const { GET } = await import("@/app/organizer/export/[kind]/route");
    const response = await GET(new Request("http://test"), { params: Promise.resolve({ kind }) });
    expect(response.status).toBe(status);
    expect(session.from).not.toHaveBeenCalled();
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it("cannot run organizer actions", async () => {
    const actions = await import("@/app/organizer/actions");
    for (const action of Object.values(actions)) {
      await expect(action(form({ teamId: UUID, userId: UUID, reason: "r" }))).rejects.toThrow(
        `redirect:${location}`
      );
    }
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it("cannot load organizer pages", async () => {
    const pages = await Promise.all([
      import("@/app/organizer/(dashboard)/layout"),
      import("@/app/organizer/(dashboard)/page"),
      import("@/app/organizer/(dashboard)/roster/page"),
      import("@/app/organizer/(dashboard)/teams/page"),
      import("@/app/organizer/(dashboard)/teams/[id]/page"),
      import("@/app/organizer/(dashboard)/access/page"),
      import("@/app/organizer/(dashboard)/audit/page"),
    ]);
    const props = {
      children: null,
      params: Promise.resolve({ id: UUID }),
      searchParams: Promise.resolve({}),
    };
    for (const page of pages) {
      const Page = page.default as (p: typeof props) => Promise<unknown>;
      await expect(Page(props)).rejects.toThrow(`redirect:${location}`);
    }
    expect(session.from).not.toHaveBeenCalled();
  });
});

describe("organizer actions", () => {
  beforeEach(() => signIn(["organizer"], "aal2"));

  it("passes the exception and reason to the audited database function", async () => {
    const { setTeamStatus } = await import("@/app/organizer/actions");
    await expect(
      setTeamStatus(form({ teamId: UUID, action: "register", reason: " late ", override: "on" }))
    ).rejects.toThrow(`redirect:/organizer/teams/${UUID}?notice=team_updated`);
    expect(session.rpc).toHaveBeenCalledWith("organizer_set_team_status", {
      p_team_id: UUID,
      p_action: "register",
      p_reason: "late",
      p_override: true,
    });
  });

  it("requires a reason to change organizer access", async () => {
    const { revokeOrganizerAccess } = await import("@/app/organizer/actions");
    await expect(revokeOrganizerAccess(form({ userId: UUID, reason: "  " }))).rejects.toThrow(
      "redirect:/organizer/access?error=reason_required"
    );
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it("uses team lead wording if the selected member is no longer on the roster", async () => {
    vi.stubEnv("NEXT_PUBLIC_FEATURE_REGISTRATION", "true");
    try {
      session.rpc.mockResolvedValue({ error: { code: "P0001", message: "Captaincy can only go to a current team member." } });
      const { organizerTeamAction } = await import("@/lib/teams/actions");
      const userId = "00000000-0000-4000-8000-000000000002";
      await expect(organizerTeamAction(null, form({ decision: "captain", teamId: UUID, userId, reason: "Roster update" })))
        .resolves.toEqual({ ok: false, message: "Choose a current team member as team lead." });
      expect(session.rpc).toHaveBeenCalledWith("organizer_set_captain", {
        p_team_id: UUID, p_user_id: userId, p_reason: "Roster update",
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

function fixture(): OrganizerSnapshot {
  const snapshot: OrganizerSnapshot = {
    event: { registration_enabled: true, registration_open_at: null, registration_close_at: null, max_registered_participants: 150 },
    profiles: [],
    roles: [],
    teams: [
      { id: "registered", team_number: 1, name: "Alpha", status: "registered" },
      { id: "locked", team_number: 2, name: "Bravo", status: "locked" },
      { id: "pending", team_number: null, name: "Charlie", status: "pending_review" },
      { id: "forming", team_number: null, name: "Delta", status: "forming" },
      { id: "withdrawn", team_number: 3, name: "Echo", status: "withdrawn" },
    ],
    memberships: [],
    invitations: [
      {
        id: "i1",
        team_id: "forming",
        direction: "team_invite",
        invitee_email: "Solo@umich.edu",
        status: "pending",
        expires_at: "2027-01-19T00:00:00Z",
      },
    ],
    agreementUserIds: [],
  };
  const add = (id: string, teamId: string | null) => {
    snapshot.profiles.push({
      id,
      email: `${id}@umich.edu`,
      full_name: id,
      program_category: "mba",
      program_detail: null,
      discoverable_opt_in: id === "solo",
    });
    snapshot.roles.push({ user_id: id, role: "participant", granted_at: "2027-01-01", revoked_at: null });
    snapshot.agreementUserIds.push(id);
    if (teamId) snapshot.memberships.push({ team_id: teamId, user_id: id, member_role: "member" });
  };
  for (const team of ["registered", "locked", "pending"]) {
    for (let i = 0; i < 4; i++) add(`${team}${i}`, team);
  }
  add("forming0", "forming");
  add("withdrawn0", "withdrawn");
  add("solo", null);
  return snapshot;
}

/** Serves each table's rows to the organizer queries. */
function tables(rows: Record<string, unknown[]>) {
  return (table: string) => {
    const query: Record<string, unknown> = {};
    for (const method of ["select", "eq", "order"]) query[method] = () => query;
    query.range = async () => ({ data: rows[table] ?? [], error: null });
    query.single = async () => ({ data: fixture().event, error: null });
    return query;
  };
}

describe("counts, filters and exports", () => {
  it("does not count an expired invitation as an outstanding action", () => {
    const snapshot = fixture();
    const team = snapshot.teams[0]!;
    const invitee = snapshot.profiles[0]!;
    snapshot.invitations = [
      {
        id: "old",
        team_id: team.id,
        direction: "team_invite",
        invitee_email: invitee.email,
        status: "pending",
        expires_at: "2027-01-01T00:00:00Z",
      },
    ];
    const at = (iso: string) => {
      const now = new Date(iso);
      const entry = buildTeams(snapshot, now).find((t) => t.id === team.id)!;
      return {
        expired: entry.invitations.map((i) => i.expired),
        team: entry.actions.includes("pending_invitation"),
        roster: buildRoster(snapshot, now)
          .find((e) => e.email === invitee.email)!
          .actions.includes("pending_invitation"),
      };
    };
    expect(at("2026-12-31T23:59:59Z")).toEqual({ expired: [false], team: true, roster: true });
    expect(at("2027-01-01T00:00:00Z")).toEqual({ expired: [true], team: false, roster: false });
  });

  it("lets organizers clear an expired invitation from team review", async () => {
    signIn(["organizer"], "aal2");
    const team = fixture().teams[0]!;
    const invite = {
      id: "old",
      team_id: team.id,
      direction: "team_invite",
      invitee_email: "late@umich.edu",
      status: "pending",
      expires_at: "2020-01-01T00:00:00Z",
    };
    session.from.mockImplementation(tables({ teams: [team], team_invitations: [invite] }));
    const { default: Page } = await import("@/app/organizer/(dashboard)/teams/[id]/page");
    const html = renderToStaticMarkup(
      await Page({ params: Promise.resolve({ id: team.id }), searchParams: Promise.resolve({}) })
    );
    expect(html).toContain("late@umich.edu");
    expect(html).toContain("Expired");
    expect(html).toContain('value="old"');
    expect(html).toContain("Clear");
  });

  it("counts registered participants from registered and locked teams only", () => {
    expect(buildOverview(fixture())).toEqual({
      verifiedAccounts: 15,
      eligibleProfiles: 15,
      discoverableStudents: 1,
      formingTeams: 1,
      completedRegistrations: 2,
      pendingReviews: 1,
      registeredParticipants: 8,
    });
  });

  it("filters by search, team status and outstanding action", () => {
    const roster = buildRoster(fixture());
    expect(filterRoster(roster, { q: "bravo" })).toHaveLength(4);
    expect(filterRoster(roster, { status: "no_team" }).map((r) => r.userId)).toEqual(["solo", "withdrawn0"]);
    expect(filterRoster(roster, { action: "pending_invitation" }).map((r) => r.userId)).toEqual(["solo"]);
    expect(filterRoster(roster, { program: "one_year_masters" })).toEqual([]);
    expect(filterRoster(roster, { team: "pending", action: "team_review" })).toHaveLength(4);
  });

  it("reports blockers only for teams still awaiting registration", () => {
    const teams = buildTeams(fixture());
    expect(teams.find((t) => t.id === "registered")!.blockers).toEqual([]);
    expect(teams.find((t) => t.id === "pending")!.blockers).toEqual([]);
    expect(teams.find((t) => t.id === "forming")!.blockers).toHaveLength(1);
  });

  it("blocks teams awaiting registration until registration opens", () => {
    const snapshot = fixture();
    snapshot.event.registration_open_at = "2027-01-10T00:00:00Z";
    const blockers = (now: string) =>
      buildTeams(snapshot, new Date(now)).find((t) => t.id === "pending")!.blockers;
    expect(blockers("2027-01-09T00:00:00Z")).toEqual(["Registration has not opened yet."]);
    expect(blockers("2027-01-10T00:00:00Z")).toEqual([]);
  });

  it("lists both registered and locked teams when drilling into completed registrations", async () => {
    signIn(["organizer"], "aal2");
    session.from.mockImplementation(tables({ teams: fixture().teams }));
    const { default: Page } = await import("@/app/organizer/(dashboard)/teams/page");
    const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ status: "completed" }) }));
    expect(html).toContain("Alpha");
    expect(html).toContain("Bravo");
    expect(html).not.toContain("Charlie");

    const { default: Overview } = await import("@/app/organizer/(dashboard)/page");
    expect(renderToStaticMarkup(await Overview())).toContain("/organizer/teams?status=completed");
  });

  it("offers no roster filter option for withdrawn teams, which could never match", async () => {
    signIn(["organizer"], "aal2");
    session.from.mockImplementation(tables({ teams: fixture().teams }));
    const { default: Page } = await import("@/app/organizer/(dashboard)/roster/page");
    const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
    expect(html).toContain('value="registered"');
    expect(html).toContain("Alpha");
    expect(html).not.toContain('value="withdrawn"');
    expect(html).not.toContain("Echo");
  });

  it("lists only officially registered teams on the registered teams tab", async () => {
    signIn(["organizer"], "aal2");
    session.from.mockImplementation(tables({ teams: fixture().teams }));
    const { default: Page } = await import("@/app/organizer/(dashboard)/registered/page");
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain("2 officially registered teams");
    expect(html).toContain("Alpha");
    expect(html).toContain("Bravo");
    for (const name of ["Charlie", "Delta", "Echo"]) expect(html).not.toContain(name);
  });

  it("names MBA tracks and one-year master's degrees and shows no captain label", async () => {
    signIn(["organizer"], "aal2");
    const team = fixture().teams[0]!;
    const profile = (id: string, program_category: string, program_detail: string | null) => ({
      id,
      email: `${id}@umich.edu`,
      full_name: id,
      program_category,
      program_detail,
    });
    session.from.mockImplementation(
      tables({
        teams: [team],
        profiles: [
          profile("a", "remote_mba", "Full-Time MBA"),
          profile("b", "one_year_masters", "Master of Accounting"),
          profile("c", "one_year_masters", null),
          profile("d", "weekend_mba", null),
        ],
        team_memberships: ["a", "b", "c", "d"].map((id) => ({
          team_id: team.id,
          user_id: id,
          member_role: id === "a" ? "captain" : "member",
        })),
      })
    );
    const { default: Registered } = await import("@/app/organizer/(dashboard)/registered/page");
    const { default: Detail } = await import("@/app/organizer/(dashboard)/teams/[id]/page");
    const pages = [
      await Registered(),
      await Detail({ params: Promise.resolve({ id: team.id }), searchParams: Promise.resolve({}) }),
    ];
    for (const page of pages) {
      const html = renderToStaticMarkup(page);
      expect(html).toContain("Master of Accounting");
      expect(html).toContain("One-year master&#x27;s");
      expect(html).toContain("Remote MBA");
      expect(html).toContain("Weekend MBA");
      expect(html).not.toContain("Full-Time MBA");
      expect(html).not.toContain("Captain");
    }
  });

  it("highlights the current organizer tab", async () => {
    const { OrganizerNav } = await import("@/components/organizer/nav");
    const current = (path: string) => {
      pathname.mockReturnValue(path);
      return renderToStaticMarkup(createElement(OrganizerNav)).match(/aria-current="page"[^>]*>([^<]+)/)?.[1];
    };
    expect(current("/organizer")).toBe("Overview");
    expect(current("/organizer/registered")).toBe("Registered teams");
    expect(current("/organizer/teams/abc")).toBe("Teams");
  });

  it("identifies the team lead and explains what transferring the role does", async () => {
    signIn(["organizer"], "aal2");
    session.rpc.mockResolvedValue({ data: [{
      id: UUID, name: "Alpha", status: "pending_review", teamNumber: null, waitlisted: false, blockers: [],
      members: [
        { userId: "alice", name: "Alice", program: "remote_mba", role: "captain" },
        { userId: "blair", name: "Blair", program: "weekend_mba", role: "member" },
      ],
    }] });
    const { default: Page } = await import("@/app/organizer/team-reviews/page");
    const html = renderToStaticMarkup(await Page());

    expect(html).toContain("<li>Alice · Remote MBA · Team lead</li>");
    expect(html).toContain("<li>Blair · Weekend MBA</li>");
    expect(html).not.toMatch(/>[\s\w·]*captain/i);
    expect(html).toContain('New team lead<select name="userId"');
    expect(html).toContain('<option value="blair">Blair</option>');
    expect(html).toMatch(/<button(?=[^>]*\bname="decision")(?=[^>]*\bvalue="captain")[^>]*>Transfer team lead<\/button>/);
    expect(html).toContain("Transferring the role moves roster-management rights to the selected team member.");
  });

  it("exports only the required roster fields", () => {
    const rows = buildExportRows("roster", fixture());
    expect(rows[0]).toEqual(["name", "verified_email", "program", "team_number", "team_status"]);
    expect(rows).toHaveLength(16);
    expect(rows).toContainEqual(["locked0", "locked0@umich.edu", "MBA", "Team 002", "Locked"]);
  });

  it("limits the provisioning list to names and emails of registered participants", () => {
    const rows = buildExportRows("cognition_provisioning", fixture());
    expect(rows[0]).toEqual(["name", "email"]);
    expect(rows).toHaveLength(9);
    expect(rows.every((row) => row.length === 2)).toBe(true);
  });

  it("neutralizes spreadsheet formulas and quotes separators", () => {
    expect(toCsv([["=HYPERLINK(\"x\")", "a,b", "plain"]])).toBe(
      '"\'=HYPERLINK(""x"")","a,b",plain\r\n'
    );
  });

  it("serves a no-store CSV and records it, and withholds the file if recording fails", async () => {
    signIn(["organizer"], "aal2");
    const result = { data: [], error: null };
    const query: Record<string, unknown> = {};
    for (const method of ["select", "eq", "order"]) query[method] = () => query;
    query.range = async () => result;
    query.single = async () => ({ data: fixture().event, error: null });
    session.from.mockReturnValue(query);

    const { GET } = await import("@/app/organizer/export/[kind]/route");
    const get = () => GET(new Request("http://test"), { params: Promise.resolve({ kind: "roster" }) });

    const ok = await get();
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toContain("no-store");
    expect(session.rpc).toHaveBeenCalledWith("organizer_record_export", expect.objectContaining({ p_kind: "roster" }));

    session.rpc.mockResolvedValue({ error: { message: "nope" } });
    expect((await get()).status).toBe(500);
  });
});
