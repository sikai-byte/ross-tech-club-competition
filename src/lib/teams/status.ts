import { REQUIRED_TEAM_SIZE } from "@/lib/domain/eligibility";
import type { ProgramCategory } from "@/lib/domain/types";
import type { TeamWorkspace } from "@/lib/teams/types";

export interface ParticipantStatus {
  label: string;
  nextAction: string;
}

export function getParticipantStatus({
  team,
  registration,
}: Pick<TeamWorkspace, "team" | "registration">): ParticipantStatus {
  if (!team) {
    return registration.closed
      ? {
          label: "Registration closed",
          nextAction: "Contact the organizers if you need an exception.",
        }
      : {
          label: "Find a team",
          nextAction: "Create a team, accept an invitation, or ask to join a listed team.",
        };
  }

  if (team.status === "registered" || team.status === "locked") {
    return {
      label: "Registered",
      nextAction:
        team.status === "locked"
          ? "Your roster is locked. Contact the organizers about any change."
          : "Your team is registered for the competition.",
    };
  }

  if (team.status === "pending_review") {
    return team.waitlisted
      ? {
          label: "Waitlisted",
          nextAction: "Registration is full. The organizers will contact you if a place opens.",
        }
      : { label: "Pending review", nextAction: "Waiting for the organizers to review your team." };
  }

  if (registration.closed) {
    return {
      label: "Registration closed",
      nextAction: "Your team is not registered. Contact the organizers if you need an exception.",
    };
  }

  const size = team.members.length;
  if (size === REQUIRED_TEAM_SIZE && team.members.some((m) => !m.agreementAccepted)) {
    return {
      label: "Awaiting agreement",
      nextAction: registration.agreementPublished
        ? "Every member must accept the participation agreement."
        : "The organizers have not published the final participation agreement yet.",
    };
  }

  const nextAction =
    size < REQUIRED_TEAM_SIZE
      ? "Invite students or list your team to fill the open seats."
      : team.blockers.length > 0
        ? "Resolve the items below before requesting registration."
        : team.isCaptain
          ? "Request registration."
          : "Ask your captain to request registration.";

  return { label: `Team forming — ${size}/${REQUIRED_TEAM_SIZE}`, nextAction };
}

export function formatProgram(program: ProgramCategory | null): string {
  switch (program) {
    case "mba":
      return "MBA";
    case "one_year_masters":
      return "One-year master's";
    case "other_needs_review":
      return "Other (needs review)";
    default:
      return "Program not declared";
  }
}

export function formatEasternTime(iso: string): string {
  return `${new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Detroit",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso))} ET`;
}
