import {
  APPROVED_ANNOUNCEMENTS_DEFAULTS,
  APPROVED_EVENT_DEFAULTS,
  APPROVED_FAQ_DEFAULTS,
  APPROVED_MILESTONES_DEFAULTS,
  APPROVED_SPONSORS_DEFAULTS,
  DEFAULT_EVENT_ID,
  filterApprovedFaqs,
  filterApprovedMilestones,
  filterApprovedPublicAnnouncements,
  filterApprovedSponsors,
} from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { eventCopySchema, type EventCopy } from "@/lib/content/validation";
import type {
  CompetitionEvent, EventAnnouncement, EventFaqItem, EventMilestone, EventSponsor,
} from "@/lib/domain/types";
import { createServerSupabaseClient } from "@/lib/supabase/server";

type Client = NonNullable<Awaited<ReturnType<typeof createServerSupabaseClient>>>;

export interface EventContent {
  event: CompetitionEvent;
  milestones: EventMilestone[];
  sponsors: EventSponsor[];
  faqs: EventFaqItem[];
  announcements: EventAnnouncement[];
}

type RegistrationLock = { kickoffLockedAt?: string | null };

export interface OrganizerEventContent extends EventContent, RegistrationLock {
  eventDraft: EventCopy | null;
}

export function getPublicRegistrationStatus(event: CompetitionEvent, featureEnabled: boolean, now = Date.now()) {
  if (!featureEnabled) return "upcoming";
  if (event.registrationCloseAt && now >= Date.parse(event.registrationCloseAt)) return "closed";
  if (!event.registrationEnabled || (event.registrationOpenAt && now < Date.parse(event.registrationOpenAt))) return "upcoming";
  return "open";
}

const approvedDefaults: EventContent = {
  event: APPROVED_EVENT_DEFAULTS,
  milestones: APPROVED_MILESTONES_DEFAULTS,
  sponsors: APPROVED_SPONSORS_DEFAULTS,
  faqs: APPROVED_FAQ_DEFAULTS,
  announcements: APPROVED_ANNOUNCEMENTS_DEFAULTS,
};

export function toDatabaseFields(fields: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) =>
    [key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`), value]
  ));
}

function fromDatabaseFields<T>(fields: Record<string, unknown>): T {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) =>
    [key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()), value]
  )) as T;
}

export function selectPublishedContent(content: EventContent): EventContent | null {
  if (content.event.status !== "published") return null;

  return {
    event: content.event,
    milestones: filterApprovedMilestones(content.milestones),
    sponsors: filterApprovedSponsors(content.sponsors),
    faqs: filterApprovedFaqs(content.faqs),
    announcements: filterApprovedPublicAnnouncements(content.announcements),
  };
}

async function loadContent(client: Client, eventId: string, publicOnly: boolean): Promise<(EventContent & RegistrationLock) | null> {
  const includeKickoff = !publicOnly && getFeatureFlags().participantResourcesEnabled;
  const eventColumns = "id,slug,name,term_label,tagline,hero_summary,timezone,registration_open_at,registration_close_at,max_registered_participants,waitlist_enabled,registration_enabled,prize_copy,contact_emails,maizepages_url,status";
  const events = client.from("events");
  const eventQuery = (includeKickoff ? events.select(`${eventColumns},kickoff_locked_at`) : events.select(eventColumns))
    .eq("id", eventId);
  const event = await (publicOnly ? eventQuery.eq("status", "published") : eventQuery).maybeSingle();
  if (event.error) throw new Error("Could not load event.");
  if (!event.data) return null;

  const milestones = client.from("milestones").select(
    "id,event_id,title,starts_at,ends_at,display_label,location,external_url,sort_order,publication_status"
  ).eq("event_id", eventId).order("sort_order").order("id");
  const sponsors = client.from("sponsors").select(
    "id,event_id,name,tier,recognition_copy,website_url,logo_asset_path,sort_order,publication_status"
  ).eq("event_id", eventId).order("sort_order").order("id");
  const faqs = client.from("faq_items").select(
    "id,event_id,question,answer,sort_order,publication_status"
  ).eq("event_id", eventId).order("sort_order").order("id");
  const announcements = client.from("announcements").select(
    "id,event_id,title,body,audience,publication_status,published_at"
  ).eq("event_id", eventId).order("published_at", { ascending: false, nullsFirst: false }).order("id");

  const [m, s, f, a] = await Promise.all(publicOnly ? [
    milestones.eq("publication_status", "approved"),
    sponsors.eq("publication_status", "approved"),
    faqs.eq("publication_status", "approved"),
    announcements.eq("publication_status", "approved").eq("audience", "public"),
  ] : [milestones, sponsors, faqs, announcements]);

  if (m.error || s.error || f.error || a.error) throw new Error("Could not load event content.");

  const { kickoffLockedAt, ...competitionEvent } = fromDatabaseFields<CompetitionEvent & RegistrationLock>(event.data);
  return {
    event: competitionEvent,
    ...(includeKickoff ? { kickoffLockedAt: kickoffLockedAt ?? null } : {}),
    milestones: (m.data ?? []).map(fromDatabaseFields<EventMilestone>),
    sponsors: (s.data ?? []).map(fromDatabaseFields<EventSponsor>),
    faqs: (f.data ?? []).map(fromDatabaseFields<EventFaqItem>),
    announcements: (a.data ?? []).map(fromDatabaseFields<EventAnnouncement>),
  };
}

export async function getPublicEventContent(eventId = DEFAULT_EVENT_ID) {
  const client = await createServerSupabaseClient();
  const content = client
    ? await loadContent(client, eventId, true)
    : eventId === DEFAULT_EVENT_ID ? approvedDefaults : null;
  return content && selectPublishedContent(content);
}

export async function getOrganizerEventContent(eventId = DEFAULT_EVENT_ID): Promise<OrganizerEventContent | null> {
  const client = await createServerSupabaseClient();
  if (!client) throw new Error("Content storage is not configured.");
  const content = await loadContent(client, eventId, false);
  if (!content) return null;

  const draft = await client.from("event_content_drafts").select("copy").eq("event_id", eventId).maybeSingle();
  if (draft.error) throw new Error("Could not load event draft.");

  return {
    ...content,
    eventDraft: draft.data ? eventCopySchema.parse(fromDatabaseFields(draft.data.copy)) : null,
  };
}
