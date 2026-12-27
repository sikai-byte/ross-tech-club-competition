import { evaluateOnboardingEligibility } from "@/lib/auth/policy";
import { evaluateTeamRegistrationEligibility } from "@/lib/domain/eligibility";
import { PROGRAM_CATEGORY_LABELS } from "@/lib/domain/programs";
import type { ProgramCategory, TeamStatus } from "@/lib/domain/types";
import type {
  InvitationRow,
  MembershipRow,
  OrganizerSnapshot,
  ProfileRow,
  TeamRow,
} from "@/lib/organizer/data";

export const PROGRAM_LABELS: Record<ProgramCategory | "undeclared", string> = {
  ...PROGRAM_CATEGORY_LABELS,
  undeclared: "Undeclared",
};

export const PROGRAM_FILTER_OPTIONS = Object.entries(PROGRAM_LABELS)
  .filter(([category]) => category !== "other_needs_review");

/** Names the specific one-year master's degree when the student has given it. */
export function programLabel(profile: Pick<ProfileRow, "program_category" | "program_detail">): string {
  return (
    (profile.program_category === "one_year_masters" && profile.program_detail) ||
    PROGRAM_LABELS[profile.program_category ?? "undeclared"]
  );
}

export const TEAM_STATUS_LABELS: Record<TeamStatus | "no_team", string> = {
  forming: "Forming",
  pending_review: "Pending review",
  registered: "Registered",
  locked: "Locked",
  withdrawn: "Withdrawn",
  no_team: "No team",
};

export const ACTION_LABELS = {
  declare_program: "Program not declared",
  eligibility_review: "Eligibility review",
  agreement: "Agreement not accepted",
  no_team: "No team",
  incomplete_team: "Incomplete team",
  team_review: "Team awaiting review",
  pending_invitation: "Pending invitation",
} as const;

export type OutstandingAction = keyof typeof ACTION_LABELS;

export interface RosterEntry {
  userId: string;
  fullName: string;
  email: string;
  program: ProgramCategory | "undeclared";
  programLabel: string;
  teamId: string | null;
  teamName: string | null;
  teamNumber: number | null;
  status: TeamStatus | "no_team";
  actions: OutstandingAction[];
}

export interface TeamEntry extends TeamRow {
  members: (ProfileRow & { isCaptain: boolean; acceptedAgreement: boolean })[];
  invitations: (InvitationRow & { expired: boolean })[];
  /** Why the team cannot be registered without action; empty once registered or withdrawn. */
  blockers: string[];
  actions: OutstandingAction[];
}

export const isRegisteredStatus = (status: TeamStatus) =>
  status === "registered" || status === "locked";

// Expiry does not update the stored status.
const isExpired = (invite: InvitationRow, now: Date) => Date.parse(invite.expires_at) <= now.getTime();

function index(snapshot: OrganizerSnapshot) {
  const profiles = new Map(snapshot.profiles.map((p) => [p.id, p]));
  const teams = new Map(snapshot.teams.map((t) => [t.id, t]));
  const membersByTeam = new Map<string, MembershipRow[]>();
  for (const m of snapshot.memberships) {
    membersByTeam.set(m.team_id, [...(membersByTeam.get(m.team_id) ?? []), m]);
  }
  const participantIds = snapshot.roles
    .filter((r) => r.role === "participant" && r.revoked_at === null)
    .map((r) => r.user_id);
  return { profiles, teams, membersByTeam, participantIds };
}

export function countRegisteredParticipants(snapshot: OrganizerSnapshot): number {
  const registered = new Set(
    snapshot.teams.filter((t) => isRegisteredStatus(t.status)).map((t) => t.id)
  );
  return snapshot.memberships.filter((m) => registered.has(m.team_id)).length;
}

export function buildOverview(snapshot: OrganizerSnapshot) {
  const { profiles, participantIds } = index(snapshot);
  const participants = participantIds.flatMap((id) => profiles.get(id) ?? []);
  const teamsWith = (...statuses: TeamStatus[]) =>
    snapshot.teams.filter((t) => statuses.includes(t.status)).length;

  return {
    verifiedAccounts: participants.length,
    eligibleProfiles: participants.filter(
      (p) => evaluateOnboardingEligibility({ programCategory: p.program_category }).eligible
    ).length,
    discoverableStudents: participants.filter((p) => p.discoverable_opt_in).length,
    formingTeams: teamsWith("forming"),
    completedRegistrations: teamsWith("registered", "locked"),
    pendingReviews: teamsWith("pending_review"),
    registeredParticipants: countRegisteredParticipants(snapshot),
  };
}

export function buildTeams(snapshot: OrganizerSnapshot, now: Date = new Date()): TeamEntry[] {
  const { profiles, membersByTeam } = index(snapshot);
  const agreed = new Set(snapshot.agreementUserIds);
  const registeredParticipants = countRegisteredParticipants(snapshot);
  const { event } = snapshot;

  return snapshot.teams
    .map((team): TeamEntry => {
      const members = (membersByTeam.get(team.id) ?? []).flatMap((m) => {
        const profile = profiles.get(m.user_id);
        return profile
          ? [{ ...profile, isCaptain: m.member_role === "captain", acceptedAgreement: agreed.has(m.user_id) }]
          : [];
      });
      const invitations = snapshot.invitations
        .filter((i) => i.team_id === team.id)
        .map((i) => ({ ...i, expired: isExpired(i, now) }));
      const open = team.status === "forming" || team.status === "pending_review";
      const blockers = open
        ? evaluateTeamRegistrationEligibility({
            members: members.map((m) => ({
              userId: m.id,
              email: m.email,
              fullName: m.full_name,
              programCategory: m.program_category,
              memberRole: m.isCaptain ? "captain" : "member",
              status: "accepted",
              acceptedBindingAgreement: m.acceptedAgreement,
              activeAcceptedTeamCountInEvent: 1,
            })),
            registrationEnabled: event.registration_enabled,
            registrationOpenAt: event.registration_open_at ? new Date(event.registration_open_at) : null,
            registrationCloseAt: event.registration_close_at
              ? new Date(event.registration_close_at)
              : null,
            maxRegisteredParticipants: event.max_registered_participants,
            currentRegisteredParticipants: registeredParticipants,
            now,
          }).reasons
        : [];

      const actions: OutstandingAction[] = [];
      if (team.status === "pending_review") actions.push("team_review");
      if (team.status === "forming" && members.length < 4) actions.push("incomplete_team");
      if (invitations.some((i) => !i.expired)) actions.push("pending_invitation");

      return { ...team, members, invitations, blockers, actions };
    })
    .sort(
      (a, b) =>
        (a.team_number ?? Number.MAX_SAFE_INTEGER) - (b.team_number ?? Number.MAX_SAFE_INTEGER) ||
        a.name.localeCompare(b.name)
    );
}

export function buildRoster(snapshot: OrganizerSnapshot, now: Date = new Date()): RosterEntry[] {
  const { profiles, teams, participantIds } = index(snapshot);
  const agreed = new Set(snapshot.agreementUserIds);
  const membershipByUser = new Map(snapshot.memberships.map((m) => [m.user_id, m]));

  return participantIds
    .flatMap((id): RosterEntry[] => {
      const profile = profiles.get(id);
      if (!profile) return [];
      const teamId = membershipByUser.get(id)?.team_id;
      const found = teamId ? teams.get(teamId) : undefined;
      // A withdrawn team no longer counts as the participant's team.
      const team = found?.status === "withdrawn" ? undefined : found;
      const email = profile.email.toLowerCase();

      const actions: OutstandingAction[] = [];
      if (!profile.program_category) actions.push("declare_program");
      if (profile.program_category === "other_needs_review") actions.push("eligibility_review");
      if (!agreed.has(id)) actions.push("agreement");
      if (!team) actions.push("no_team");
      if (team?.status === "forming" && snapshot.memberships.filter((m) => m.team_id === team.id).length < 4) {
        actions.push("incomplete_team");
      }
      if (team?.status === "pending_review") actions.push("team_review");
      if (snapshot.invitations.some((i) => i.invitee_email.toLowerCase() === email && !isExpired(i, now))) {
        actions.push("pending_invitation");
      }

      return [
        {
          userId: id,
          fullName: profile.full_name,
          email: profile.email,
          program: profile.program_category ?? "undeclared",
          programLabel: programLabel(profile),
          teamId: team?.id ?? null,
          teamName: team?.name ?? null,
          teamNumber: team?.team_number ?? null,
          status: team?.status ?? "no_team",
          actions,
        },
      ];
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName) || a.email.localeCompare(b.email));
}

export interface RosterFilters {
  q?: string;
  program?: string;
  status?: string;
  action?: string;
  team?: string;
}

export function filterRoster(entries: RosterEntry[], filters: RosterFilters): RosterEntry[] {
  const q = filters.q?.trim().toLowerCase();
  return entries.filter(
    (e) =>
      (!q || [e.fullName, e.email, e.teamName ?? ""].some((v) => v.toLowerCase().includes(q))) &&
      (!filters.program || e.program === filters.program) &&
      (!filters.status || e.status === filters.status) &&
      (!filters.action || e.actions.includes(filters.action as OutstandingAction)) &&
      (!filters.team || e.teamId === filters.team)
  );
}

export function filterTeams(teams: TeamEntry[], filters: RosterFilters): TeamEntry[] {
  const q = filters.q?.trim().toLowerCase();
  return teams.filter(
    (t) =>
      (!q ||
        [t.name, ...t.members.flatMap((m) => [m.full_name, m.email])].some((v) =>
          v.toLowerCase().includes(q)
        )) &&
      (!filters.program || t.members.some((m) => (m.program_category ?? "undeclared") === filters.program)) &&
      (!filters.status ||
        (filters.status === "completed" ? isRegisteredStatus(t.status) : t.status === filters.status)) &&
      (!filters.action || t.actions.includes(filters.action as OutstandingAction))
  );
}
