import { MBA_PROGRAM_CATEGORIES } from "@/lib/domain/programs";
import type { TeamMemberSnapshot } from "@/lib/domain/types";

export const REQUIRED_TEAM_SIZE = 4;
export const MIN_MBAS_WHEN_MASTERS_PRESENT = 2;

export interface TeamEligibilityInput {
  members: TeamMemberSnapshot[];
  registrationEnabled: boolean;
  registrationOpenAt?: Date | null;
  registrationCloseAt: Date | null;
  maxRegisteredParticipants: number | null;
  currentRegisteredParticipants: number;
  hasOrganizerOverride?: boolean;
  now?: Date;
}

export interface TeamEligibilityResult {
  eligible: boolean;
  reasons: string[];
  counts: {
    acceptedMembers: number;
    mbaCount: number;
    oneYearMastersCount: number;
    otherNeedsReviewCount: number;
    undeclaredCount: number;
  };
}

/**
 * Server-side team registration eligibility rules (PRD Section 4, P0.3):
 * - Registration must be enabled and before the server-enforced cutoff.
 * - Capacity is tracked by registered participants, not total sign-ups.
 * - Exactly 4 accepted members.
 * - No person can be an accepted member of two teams in the same event.
 * - All 4 must have declared an eligible degree program and accepted the approved binding agreement.
 * - If any member is a one-year master's student, at least 2 members must be MBAs.
 * - Organizer override with logged reason can bypass non-structural exceptions when explicitly granted.
 */
export function evaluateTeamRegistrationEligibility(
  input: TeamEligibilityInput
): TeamEligibilityResult {
  const now = input.now ?? new Date();
  const reasons: string[] = [];

  const acceptedMembers = input.members.filter((m) => m.status === "accepted");
  const mbaCount = acceptedMembers.filter(
    (m) => MBA_PROGRAM_CATEGORIES.some((category) => category === m.programCategory)
  ).length;
  const oneYearMastersCount = acceptedMembers.filter(
    (m) => m.programCategory === "one_year_masters"
  ).length;
  const otherNeedsReviewCount = acceptedMembers.filter(
    (m) => m.programCategory === "other_needs_review"
  ).length;
  const undeclaredCount = acceptedMembers.filter((m) => m.programCategory === null).length;

  const counts = {
    acceptedMembers: acceptedMembers.length,
    mbaCount,
    oneYearMastersCount,
    otherNeedsReviewCount,
    undeclaredCount,
  };

  if (!input.registrationEnabled && !input.hasOrganizerOverride) {
    reasons.push("Competition registration is not currently open.");
  }

  if (
    input.registrationOpenAt &&
    now.getTime() < input.registrationOpenAt.getTime() &&
    !input.hasOrganizerOverride
  ) {
    reasons.push("Registration has not opened yet.");
  }

  if (
    input.registrationCloseAt &&
    now.getTime() > input.registrationCloseAt.getTime() &&
    !input.hasOrganizerOverride
  ) {
    reasons.push("Registration deadline has passed.");
  }

  if (
    input.maxRegisteredParticipants !== null &&
    input.currentRegisteredParticipants + acceptedMembers.length >
      input.maxRegisteredParticipants &&
    !input.hasOrganizerOverride
  ) {
    reasons.push("Registration capacity has been reached.");
  }

  if (acceptedMembers.length !== REQUIRED_TEAM_SIZE) {
    reasons.push(
      `Teams must have exactly ${REQUIRED_TEAM_SIZE} accepted members (currently ${acceptedMembers.length}).`
    );
  }

  const duplicateUsers = acceptedMembers.filter((m) => m.activeAcceptedTeamCountInEvent > 1);
  if (duplicateUsers.length > 0) {
    reasons.push("A participant cannot be an accepted member of more than one team.");
  }

  const missingAgreement = acceptedMembers.filter((m) => !m.acceptedBindingAgreement);
  if (missingAgreement.length > 0) {
    reasons.push("All team members must accept the approved participation agreement.");
  }

  if (undeclaredCount > 0) {
    reasons.push("All team members must declare their degree program before registering.");
  }

  if (otherNeedsReviewCount > 0 && !input.hasOrganizerOverride) {
    reasons.push("One or more members require organizer eligibility review.");
  }

  if (
    oneYearMastersCount > 0 &&
    mbaCount < MIN_MBAS_WHEN_MASTERS_PRESENT &&
    !input.hasOrganizerOverride
  ) {
    reasons.push(
      `Teams with one-year master's students must include at least ${MIN_MBAS_WHEN_MASTERS_PRESENT} MBA members.`
    );
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    counts,
  };
}

export function formatTeamNumber(teamNumber: number | null): string {
  if (teamNumber === null) return "Unassigned";
  return `Team ${String(teamNumber).padStart(3, "0")}`;
}
