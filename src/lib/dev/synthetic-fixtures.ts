import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import type { JudgeInvitation, TeamMemberSnapshot, UserProfile } from "@/lib/domain/types";

/**
 * DEVELOPMENT-ONLY SYNTHETIC FIXTURES
 * Used exclusively in local development and automated tests.
 * Contains zero real student PII, zero real sponsor data, and zero credentials.
 */
export const SYNTHETIC_PROFILES: UserProfile[] = [
  {
    id: "11111111-1111-4111-8111-111111111101",
    email: "alex.chen.synth@umich.edu",
    fullName: "Alex Chen (Synthetic)",
    programCategory: "mba",
    experience: "Product discovery and early-stage prototyping.",
    programDetail: "Full-Time MBA",
    graduationYear: 2027,
    priorIndustry: "Consulting",
    targetIndustry: "Technology",
    cvFilename: null,
    cvUploadedAt: null,
    bio: "Product strategy focus; interested in AI workflow tools.",
    skills: ["Product Strategy", "User Research"],
    interests: ["B2B SaaS", "AI Agents"],
    discoverableOptIn: true,
    onboardingCompletedAt: "2027-01-10T15:00:00Z",
  },
  {
    id: "11111111-1111-4111-8111-111111111102",
    email: "priya.patel.synth@umich.edu",
    fullName: "Priya Patel (Synthetic)",
    experience: null,
    programCategory: "mba",
    programDetail: "Full-Time MBA",
    graduationYear: 2028,
    priorIndustry: "Operations",
    targetIndustry: "Enterprise software",
    cvFilename: null,
    cvUploadedAt: null,
    bio: "Former operations consultant exploring technical product management.",
    skills: ["Go-to-Market", "Analytics"],
    interests: ["Enterprise Ops"],
    discoverableOptIn: true,
    onboardingCompletedAt: "2027-01-10T15:10:00Z",
  },
  {
    id: "11111111-1111-4111-8111-111111111103",
    email: "jordan.kim.synth@umich.edu",
    fullName: "Jordan Kim (Synthetic)",
    experience: null,
    programCategory: "one_year_masters",
    programDetail: "Master of Management",
    graduationYear: 2027,
    priorIndustry: null,
    targetIndustry: "Financial technology",
    cvFilename: null,
    cvUploadedAt: null,
    bio: "Data modeling and customer discovery.",
    skills: ["SQL", "Prototyping"],
    interests: ["Fintech", "Developer Tools"],
    discoverableOptIn: false,
    onboardingCompletedAt: "2027-01-10T15:20:00Z",
  },
  {
    id: "11111111-1111-4111-8111-111111111104",
    email: "maya.lopez.synth@umich.edu",
    fullName: "Maya Lopez (Synthetic)",
    experience: null,
    programCategory: "one_year_masters",
    programDetail: "Master of Business Analytics",
    graduationYear: 2027,
    priorIndustry: null,
    targetIndustry: null,
    cvFilename: null,
    cvUploadedAt: null,
    bio: "Analytics and UX iteration.",
    skills: ["Python", "Data Visualization"],
    interests: ["Product Analytics"],
    discoverableOptIn: true,
    onboardingCompletedAt: "2027-01-10T15:30:00Z",
  },
];

export const SYNTHETIC_JUDGE_INVITATION: JudgeInvitation = {
  id: "33333333-3333-4333-8333-333333333301",
  eventId: DEFAULT_EVENT_ID,
  email: "external.judge.synth@example.com",
  status: "pending",
  expiresAt: "2027-02-20T05:00:00Z",
};

export function createSyntheticMember(
  overrides: Partial<TeamMemberSnapshot> = {}
): TeamMemberSnapshot {
  return {
    userId: "11111111-1111-4111-8111-111111111101",
    email: "student.synth@umich.edu",
    fullName: "Synthetic Student",
    programCategory: "mba",
    memberRole: "member",
    status: "accepted",
    acceptedBindingAgreement: true,
    activeAcceptedTeamCountInEvent: 1,
    ...overrides,
  };
}
