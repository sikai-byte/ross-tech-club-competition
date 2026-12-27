export type EventStatus = "draft" | "published" | "archived";
export type PublicationStatus = "draft" | "approved" | "archived";
export type ProgramCategory = "mba" | "remote_mba" | "weekend_mba" | "one_year_masters" | "other_needs_review";
export type RoleType = "participant" | "judge" | "organizer";
export type TeamStatus = "forming" | "pending_review" | "registered" | "locked" | "withdrawn";
export type MembershipRole = "captain" | "member";
export type MembershipStatus = "accepted" | "removed" | "left";
export type InvitationStatus = "pending" | "accepted" | "declined" | "expired" | "revoked";
export type SponsorTier = "technology_partner" | "title" | "gold" | "silver" | "supporting";
export type AnnouncementAudience = "public" | "participants" | "registered_teams" | "finalists" | "judges";
export type MfaLevel = "aal1" | "aal2";

export interface CompetitionEvent {
  id: string;
  slug: string;
  name: string;
  termLabel: string;
  tagline: string;
  heroSummary: string;
  timezone: string;
  registrationOpenAt: string | null;
  registrationCloseAt: string | null;
  maxRegisteredParticipants: number | null;
  waitlistEnabled: boolean;
  registrationEnabled: boolean;
  prizeCopy: string;
  contactEmails: string[];
  maizepagesUrl: string | null;
  status: EventStatus;
}

export interface EventMilestone {
  id: string;
  eventId: string;
  title: string;
  startsAt: string | null;
  endsAt: string | null;
  displayLabel: string;
  location: string | null;
  externalUrl: string | null;
  sortOrder: number;
  publicationStatus: PublicationStatus;
}

export interface EventSponsor {
  id: string;
  eventId: string;
  name: string;
  tier: SponsorTier;
  recognitionCopy: string;
  websiteUrl: string | null;
  logoAssetPath: string | null;
  sortOrder: number;
  publicationStatus: PublicationStatus;
}

export interface EventFaqItem {
  id: string;
  eventId: string;
  question: string;
  answer: string;
  sortOrder: number;
  publicationStatus: PublicationStatus;
}

export interface EventAnnouncement {
  id: string;
  eventId: string;
  title: string;
  body: string;
  audience: AnnouncementAudience;
  publicationStatus: PublicationStatus;
  publishedAt: string | null;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  programCategory: ProgramCategory | null;
  programDetail: string | null;
  graduationYear: number | null;
  priorIndustry: string | null;
  targetIndustry: string | null;
  cvFilename: string | null;
  cvUploadedAt: string | null;
  experience: string | null;
  bio: string | null;
  skills: string[];
  interests: string[];
  discoverableOptIn: boolean;
  onboardingCompletedAt: string | null;
}

export interface RoleAssignment {
  id: string;
  eventId: string;
  userId: string;
  role: RoleType;
  revokedAt: string | null;
}

export interface JudgeInvitation {
  id: string;
  eventId: string;
  email: string;
  status: InvitationStatus;
  expiresAt: string;
}

export interface TeamMemberSnapshot {
  userId: string;
  email: string;
  fullName: string;
  programCategory: ProgramCategory | null;
  memberRole: MembershipRole;
  status: MembershipStatus;
  acceptedBindingAgreement: boolean;
  activeAcceptedTeamCountInEvent: number;
}
