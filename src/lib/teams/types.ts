import type {
  InvitationStatus,
  MembershipRole,
  ProgramCategory,
  TeamStatus,
} from "@/lib/domain/types";

/** Shapes returned by the get_team_workspace / get_team_directory / organizer_list_teams RPCs. */
export interface TeamMember {
  userId: string;
  name: string;
  program: ProgramCategory | null;
  role: MembershipRole;
  agreementAccepted: boolean;
}

export interface PendingRequest {
  id: string;
  direction: "team_invite" | "join_request";
  name: string | null;
  program: ProgramCategory | null;
  email: string | null;
  expiresAt: string;
}

export interface MyTeam {
  id: string;
  name: string;
  status: TeamStatus;
  teamNumber: number | null;
  waitlisted: boolean;
  isDiscoverable: boolean;
  rolesSought: string | null;
  description: string | null;
  isCaptain: boolean;
  blockers: string[];
  members: TeamMember[];
  pending: PendingRequest[];
}

export interface TeamWorkspace {
  userId: string;
  registration: {
    enabled: boolean;
    closed: boolean;
    closesAt: string | null;
    full: boolean;
    waitlist: boolean;
    agreementPublished: boolean;
  };
  listing: {
    optedIn: boolean;
    showBio: boolean;
    showSkills: boolean;
    availability: string | null;
    profileComplete: boolean;
  };
  team: MyTeam | null;
  /** Invitations addressed to the caller and the caller's own open join requests. */
  invitations: {
    id: string;
    direction: "team_invite" | "join_request";
    teamName: string;
    memberCount: number;
    expiresAt: string;
    status?: InvitationStatus;
  }[];
}

export interface TeamDirectory {
  students: {
    userId: string;
    name: string;
    program: ProgramCategory;
    bio: string | null;
    skills: string[];
    availability: string | null;
  }[];
  teams: {
    teamId: string;
    name: string;
    openSeats: number;
    rolesSought: string | null;
    description: string | null;
    requested: boolean;
  }[];
}

export interface OrganizerTeam {
  id: string;
  name: string;
  status: TeamStatus;
  teamNumber: number | null;
  waitlisted: boolean;
  blockers: string[];
  members: Omit<TeamMember, "agreementAccepted">[];
}
