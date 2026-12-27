import {
  APPROVED_EVENT_DEFAULTS, APPROVED_FAQ_DEFAULTS, APPROVED_MILESTONES_DEFAULTS,
} from "@/lib/config/event-defaults";
import type { OrganizerEventContent } from "@/lib/content/public-content";

export function getPreviewContent(): OrganizerEventContent {
  const event = { ...APPROVED_EVENT_DEFAULTS, contactEmails: ["organizer@example.com"] };
  return {
    event,
    eventDraft: {
      name: event.name,
      termLabel: event.termLabel,
      tagline: event.tagline,
      heroSummary: "Teams of four turn product strategy into a working prototype using AI software engineering agents.",
      prizeCopy: event.prizeCopy,
      maizepagesUrl: null,
      contactEmails: event.contactEmails,
    },
    milestones: [
      ...APPROVED_MILESTONES_DEFAULTS,
      {
        id: "preview-milestone", eventId: event.id, title: "Optional office hours", displayLabel: "Date pending",
        location: null, startsAt: null, endsAt: null, externalUrl: null, sortOrder: 20, publicationStatus: "draft",
      },
    ],
    sponsors: [
      {
        id: "preview-sponsor", eventId: event.id, name: "Example Technology Partner", tier: "technology_partner",
        recognitionCopy: "Sample public recognition for an approved partner.", websiteUrl: null,
        logoAssetPath: null, sortOrder: 10, publicationStatus: "approved",
      },
      {
        id: "preview-sponsor-draft", eventId: event.id, name: "Example Supporting Partner", tier: "supporting",
        recognitionCopy: "Sample wording for organizer review.", websiteUrl: null,
        logoAssetPath: null, sortOrder: 20, publicationStatus: "draft",
      },
    ],
    faqs: [
      ...APPROVED_FAQ_DEFAULTS,
      {
        id: "preview-faq", eventId: event.id, question: "Will there be office hours?",
        answer: "Dates are pending organizer review.", sortOrder: 60, publicationStatus: "draft",
      },
    ],
    announcements: [
      {
        id: "preview-announcement", eventId: event.id, title: "Welcome to the competition",
        body: "Follow this page for confirmed event updates.", audience: "public", publicationStatus: "approved",
        publishedAt: "2027-01-02T15:00:00Z",
      },
      {
        id: "preview-announcement-draft", eventId: event.id, title: "Office hours planning",
        body: "Draft update for organizer review.", audience: "public", publicationStatus: "draft", publishedAt: null,
      },
    ],
  };
}
