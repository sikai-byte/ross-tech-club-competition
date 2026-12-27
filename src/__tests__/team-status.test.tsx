import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DirectoryView } from "@/components/teams/directory-view";
import { ParticipantNav, StatusCard } from "@/components/teams/ui";
import { getParticipantStatus } from "@/lib/teams/status";
import type { MyTeam, TeamMember, TeamWorkspace } from "@/lib/teams/types";

const registration: TeamWorkspace["registration"] = {
  enabled: true,
  closed: false,
  closesAt: null,
  full: false,
  waitlist: false,
  agreementPublished: true,
};

const member: TeamMember = {
  userId: "u",
  name: "Synthetic",
  program: "mba",
  role: "member",
  agreementAccepted: true,
};

function team(overrides: Partial<MyTeam> = {}, size = 2): MyTeam {
  return {
    id: "t",
    name: "Team",
    status: "forming",
    teamNumber: null,
    waitlisted: false,
    isDiscoverable: false,
    rolesSought: null,
    description: null,
    isCaptain: true,
    blockers: [],
    members: Array.from({ length: size }, (_, i) => ({ ...member, userId: `u${i}` })),
    pending: [],
    ...overrides,
  };
}

const workspace = (mine: MyTeam | null, reg = registration) =>
  ({ team: mine, registration: reg }) as TeamWorkspace;

afterEach(cleanup);

describe("Participant status messaging (PRD P0.3)", () => {
  it.each([
    ["Find a team", workspace(null)],
    ["Team forming — 2/4", workspace(team())],
    [
      "Awaiting agreement",
      workspace(team({ members: Array(4).fill({ ...member, agreementAccepted: false }) })),
    ],
    ["Pending review", workspace(team({ status: "pending_review" }, 4))],
    ["Waitlisted", workspace(team({ status: "pending_review", waitlisted: true }, 4))],
    ["Registered", workspace(team({ status: "registered", teamNumber: 14 }, 4))],
    ["Registered", workspace(team({ status: "locked" }, 4), { ...registration, closed: true })],
    ["Registration closed", workspace(null, { ...registration, closed: true })],
    ["Registration closed", workspace(team(), { ...registration, closed: true })],
  ])("shows %s", (label, input) => {
    expect(getParticipantStatus(input).label).toBe(label);
  });

  it("shows the team number, full status and the MaizePages distinction", () => {
    render(<StatusCard workspace={workspace(team({ status: "registered", teamNumber: 14 }, 4))} />);
    expect(screen.getByText("Team 014")).toBeTruthy();
    expect(screen.getByText(/separate from RSVPing to events on MaizePages/)).toBeTruthy();
    cleanup();

    render(<StatusCard workspace={workspace(null, { ...registration, full: true, waitlist: true })} />);
    expect(screen.getByText(/join the waitlist/)).toBeTruthy();
  });
});

describe("Discovery with registration disabled", () => {
  it("omits the My team link", () => {
    render(<ParticipantNav myTeam={false} directory />);
    expect(screen.queryByText("My team")).toBeNull();
    expect(screen.getByText("Find teammates")).toBeTruthy();
  });

  it.each([
    ["Invite to team", workspace(team())],
    ["Request to join", workspace(null)],
  ])("hides %s", (control, input) => {
    const view = (teamActions: boolean) => (
      <DirectoryView
        workspace={{
          ...input,
          listing: {
            optedIn: false,
            showBio: false,
            showSkills: false,
            availability: null,
            profileComplete: true,
          },
        }}
        directory={{
          teams: [
            {
              teamId: "other",
              name: "Other",
              description: null,
              rolesSought: null,
              openSeats: 1,
              requested: false,
            },
          ],
          students: [
            {
              userId: "s",
              name: "Listed",
              program: "mba",
              bio: null,
              skills: [],
              availability: null,
            },
          ],
        }}
        teamActions={teamActions}
      />
    );
    const { rerender } = render(view(true));
    expect(screen.getByRole("button", { name: control })).toBeTruthy();
    rerender(view(false));
    expect(screen.queryByRole("button", { name: control })).toBeNull();
  });
});
