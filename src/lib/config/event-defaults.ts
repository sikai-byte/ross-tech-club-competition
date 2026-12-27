import type {
  CompetitionEvent, EventAnnouncement, EventFaqItem, EventMilestone, EventSponsor,
} from "@/lib/domain/types";

export const DEFAULT_EVENT_ID = "20270000-0000-4000-8000-000000000001";

/**
 * Approved public defaults for R0.
 * Strictly excludes draft/proposed dates, unapproved sponsor titles, real case details,
 * and unconfirmed prize dollar amounts.
 */
export const APPROVED_EVENT_DEFAULTS: CompetitionEvent = {
  id: DEFAULT_EVENT_ID,
  slug: "ross-tech-club-2027",
  name: "Ross Tech Club Product Case Competition",
  termLabel: "Winter A 2027",
  tagline: "Don't just pitch it. Build it.",
  heroSummary:
    "Move beyond slide decks. Teams of four business students direct AI software engineering agents to design and ship a working product prototype—no coding background required.",
  timezone: "America/Detroit",
  registrationOpenAt: null,
  registrationCloseAt: "2027-01-21T23:59:00-05:00",
  maxRegisteredParticipants: 150,
  waitlistEnabled: true,
  registrationEnabled: false,
  prizeCopy: "Thousands of dollars in cash prizes",
  contactEmails: ["sikai@umich.edu", "sajalp@umich.edu", "rvdiora@umich.edu"],
  maizepagesUrl: null,
  status: "published",
};

/** Only established milestones are marked approved by default. */
export const APPROVED_MILESTONES_DEFAULTS: EventMilestone[] = [
  {
    id: "ms-info-session",
    eventId: DEFAULT_EVENT_ID,
    title: "Virtual Info Session",
    startsAt: "2027-01-15T13:00:00-05:00",
    endsAt: "2027-01-15T14:00:00-05:00",
    displayLabel: "Fri Jan 15, 2027 · 1:00–2:00 PM ET",
    location: "Virtual (meeting link via MaizePages)",
    externalUrl: null,
    sortOrder: 10,
    publicationStatus: "approved",
  },
  {
    id: "ms-registration-close",
    eventId: DEFAULT_EVENT_ID,
    title: "Registration Closes",
    startsAt: "2027-01-21T23:59:00-05:00",
    endsAt: null,
    displayLabel: "Thu Jan 21, 2027 · 11:59 PM ET",
    location: "Competition Platform",
    externalUrl: null,
    sortOrder: 20,
    publicationStatus: "approved",
  },
  {
    id: "ms-kickoff",
    eventId: DEFAULT_EVENT_ID,
    title: "In-Person Kickoff & Round 1 Prompt Release",
    startsAt: "2027-01-22T15:00:00-05:00",
    endsAt: "2027-01-22T16:00:00-05:00",
    displayLabel: "Fri Jan 22, 2027 · 3:00–4:00 PM ET",
    location: "Ross School of Business, Room R1210",
    externalUrl: null,
    sortOrder: 30,
    publicationStatus: "approved",
  },
  {
    id: "ms-round1-due",
    eventId: DEFAULT_EVENT_ID,
    title: "Round 1 Submission Due",
    startsAt: "2027-02-05T15:00:00-05:00",
    endsAt: null,
    displayLabel: "Fri Feb 5, 2027 · 3:00 PM ET",
    location: "Competition Platform",
    externalUrl: null,
    sortOrder: 40,
    publicationStatus: "approved",
  },
  {
    id: "ms-finalists-announced",
    eventId: DEFAULT_EVENT_ID,
    title: "Finalists Announced",
    startsAt: "2027-02-08T23:59:00-05:00",
    endsAt: null,
    displayLabel: "Mon Feb 8, 2027 · by 11:59 PM ET",
    location: "Competition Platform & Email",
    externalUrl: null,
    sortOrder: 50,
    publicationStatus: "approved",
  },
  {
    id: "ms-round2-release",
    eventId: DEFAULT_EVENT_ID,
    title: "Round 2 Prompt Releases",
    startsAt: "2027-02-09T00:00:00-05:00",
    endsAt: null,
    displayLabel: "Tue Feb 9, 2027 · 12:00 AM ET",
    location: "Competition Platform (Finalists)",
    externalUrl: null,
    sortOrder: 60,
    publicationStatus: "approved",
  },
  {
    id: "ms-finals-deliverable-1",
    eventId: DEFAULT_EVENT_ID,
    title: "Finalist Walkthrough Video & Repo Due",
    startsAt: "2027-02-17T23:59:00-05:00",
    endsAt: null,
    displayLabel: "Wed Feb 17, 2027 · 11:59 PM ET",
    location: "Competition Platform",
    externalUrl: null,
    sortOrder: 70,
    publicationStatus: "approved",
  },
  {
    id: "ms-finals",
    eventId: DEFAULT_EVENT_ID,
    title: "Live Finals Walkthrough at Ross",
    startsAt: "2027-02-19T08:30:00-05:00",
    endsAt: "2027-02-19T11:30:00-05:00",
    displayLabel: "Fri Feb 19, 2027 · 8:30–11:30 AM ET",
    location: "Ross School of Business",
    externalUrl: null,
    sortOrder: 80,
    publicationStatus: "approved",
  },
];

/** Only confirmed sponsor recognition is published by default. */
export const APPROVED_SPONSORS_DEFAULTS: EventSponsor[] = [
  {
    id: "sp-cognition",
    eventId: DEFAULT_EVENT_ID,
    name: "Cognition (Devin)",
    tier: "technology_partner",
    recognitionCopy:
      "Confirmed technology support providing Devin AI software engineering access for competing students, subject to confirmed enrollment and provisioning.",
    websiteUrl: "https://cognition.ai",
    logoAssetPath: null,
    sortOrder: 10,
    publicationStatus: "approved",
  },
];

export const APPROVED_FAQ_DEFAULTS: EventFaqItem[] = [
  {
    id: "faq-coding",
    eventId: DEFAULT_EVENT_ID,
    sortOrder: 10,
    publicationStatus: "approved",
    question: "Do I need a coding background to participate?",
    answer:
      "No coding background is required. Competing teams use AI coding agents (including Devin) to turn product strategy and specifications into working software.",
  },
  {
    id: "faq-team-size",
    eventId: DEFAULT_EVENT_ID,
    sortOrder: 20,
    publicationStatus: "approved",
    question: "What are the team size and eligibility rules?",
    answer:
      "Teams must have four members. The competition is designed for Ross MBA and one-year master's students. If a team includes one-year master's students, at least two members must be MBAs. Degree program eligibility is verified during onboarding and organizer review.",
  },
  {
    id: "faq-rounds",
    eventId: DEFAULT_EVENT_ID,
    sortOrder: 30,
    publicationStatus: "approved",
    question: "How does the two-round format work?",
    answer:
      "In Round 1, registered teams submit an anonymized written product proposal. Selected finalists advance to Round 2 to build and demonstrate a live working software prototype at Ross.",
  },
  {
    id: "faq-auth",
    eventId: DEFAULT_EVENT_ID,
    sortOrder: 40,
    publicationStatus: "approved",
    question: "How do I sign in? Is this University of Michigan SSO?",
    answer:
      "This is a Ross Tech Club-operated platform, not an official University of Michigan information system. Students sign in with a verified @umich.edu email using a six-digit one-time verification code.",
  },
  {
    id: "faq-maizepages",
    eventId: DEFAULT_EVENT_ID,
    sortOrder: 50,
    publicationStatus: "approved",
    question: "Does RSVPing on MaizePages register my team for the competition?",
    answer:
      "No. MaizePages is the official RSVP channel for the info session, kickoff, and finals events. Team registration happens separately on this platform once registration opens.",
  },
];

export const APPROVED_ANNOUNCEMENTS_DEFAULTS: EventAnnouncement[] = [];

export function filterApprovedFaqs(faqs: EventFaqItem[]): EventFaqItem[] {
  return faqs
    .filter((item) => item.publicationStatus === "approved")
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function filterApprovedPublicAnnouncements(announcements: EventAnnouncement[]): EventAnnouncement[] {
  return announcements
    .filter((item) => item.publicationStatus === "approved" && item.audience === "public")
    .sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
}

export function filterApprovedMilestones(milestones: EventMilestone[]): EventMilestone[] {
  return milestones
    .filter((item) => item.publicationStatus === "approved")
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function filterApprovedSponsors(sponsors: EventSponsor[]): EventSponsor[] {
  return sponsors
    .filter((item) => item.publicationStatus === "approved")
    .sort((a, b) => a.sortOrder - b.sortOrder);
}
