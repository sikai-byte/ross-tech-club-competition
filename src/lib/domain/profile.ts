import { z } from "zod";
import { evaluateOnboardingEligibility } from "@/lib/auth/policy";
import { REQUIRED_TEAM_SIZE } from "@/lib/domain/eligibility";
import { MBA_PROGRAM_CATEGORIES, matchesMastersProgram, PROGRAM_CATEGORY_LABELS, ROSS_MASTERS_PROGRAMS } from "@/lib/domain/programs";
import type { ProgramCategory, TeamStatus, UserProfile } from "@/lib/domain/types";

const tags = z.array(z.string().trim().min(1).max(50)).max(15);

const profileFields = z.object({
  fullName: z.string().trim().min(2).max(120),
  programCategory: z.enum([...MBA_PROGRAM_CATEGORIES, "one_year_masters"]),
  programDetail: z.string().trim().max(120).optional(),
  graduationYear: z.number().int().min(2020).max(2040).nullable().optional(),
  priorIndustry: z.string().trim().max(120).optional(),
  targetIndustry: z.string().trim().max(120).optional(),
  experience: z.string().trim().max(500).optional(),
  bio: z.string().trim().max(500).optional(),
  skills: tags,
  interests: tags,
  discoverableOptIn: z.boolean(),
}).strict();

function hasListedMastersProgram({ programCategory, programDetail }: {
  programCategory?: ProgramCategory;
  programDetail?: string;
}) {
  return programCategory !== "one_year_masters" ||
    ROSS_MASTERS_PROGRAMS.some((name) => matchesMastersProgram(name, programDetail ?? null));
}

export const profileUpdateSchema = profileFields.refine(
  hasListedMastersProgram,
  { path: ["programCategory"], message: "Select a listed Ross one-year master's program." },
);

export const profileEditSchema = profileFields.partial({ programCategory: true }).refine(
  hasListedMastersProgram,
  { path: ["programCategory"], message: "Select a listed Ross one-year master's program." },
).refine(
  ({ programCategory, programDetail }) => programCategory !== undefined || programDetail === undefined,
  { path: ["programCategory"], message: "Select a degree program to change its details." },
);

export function getProgramCategoryLabel(category: ProgramCategory | null) {
  return category ? PROGRAM_CATEGORY_LABELS[category] : "Not declared";
}

export function computeDashboardNextAction({
  profile,
  participant,
  team,
  registrationOpen,
  teamDiscoveryEnabled = false,
  hasBindingAgreement,
  bindingAgreementAccepted,
}: {
  profile: Pick<UserProfile, "programCategory" | "onboardingCompletedAt">;
  participant: boolean;
  team: { status: TeamStatus; memberCount: number } | null;
  registrationOpen: boolean;
  teamDiscoveryEnabled?: boolean;
  hasBindingAgreement: boolean;
  bindingAgreementAccepted: boolean;
}) {
  const eligibility = evaluateOnboardingEligibility(profile);
  const eligibilityLabel = !participant
    ? "No active participant role"
    : eligibility.status === "eligible_self_declared"
      ? "Eligible · self-declared"
      : eligibility.status === "organizer_review_required"
        ? "Organizer review required"
        : "Degree program required";

  const registered = team?.status === "registered" || team?.status === "locked";
  const pending = team?.status === "pending_review";
  const forming = team?.status === "forming";
  const awaitingAgreement = forming && team.memberCount >= REQUIRED_TEAM_SIZE && !bindingAgreementAccepted;

  const teamStatusLabel = registered ? "Registered"
    : pending ? "Pending review"
    : !participant ? "Not participating"
    : !registrationOpen ? "Registration closed"
    : awaitingAgreement ? "Awaiting agreement"
    : forming ? `Team forming — ${team.memberCount}/${REQUIRED_TEAM_SIZE}`
    : teamDiscoveryEnabled ? "Find a team" : "Team discovery not yet open";

  const nextAction = !participant ? "Contact the organizers if you expected participant access."
    : !profile.onboardingCompletedAt ? "Complete your profile and declare your degree program."
    : registered ? "Check the approved milestones and announcements below."
    : pending ? "Wait for organizers to review your team registration."
    : !eligibility.eligible ? eligibility.message
    : !registrationOpen ? "Check approved milestones for competition updates."
    : !forming ? teamDiscoveryEnabled
      ? "Find or form a team of four."
      : "Your profile is ready. You can find or form a team once organizers enable team discovery."
    : team.memberCount < REQUIRED_TEAM_SIZE ? "Fill the remaining spots on your team."
    : !hasBindingAgreement ? "Wait for organizers to publish the binding participation terms."
    : !bindingAgreementAccepted ? "Review and accept the binding participation agreement."
    : "Coordinate with your team to complete registration.";

  return { nextAction, teamStatusLabel, eligibilityLabel };
}
