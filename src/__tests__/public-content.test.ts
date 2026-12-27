import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  APPROVED_EVENT_DEFAULTS, APPROVED_FAQ_DEFAULTS, APPROVED_MILESTONES_DEFAULTS,
  APPROVED_SPONSORS_DEFAULTS, DEFAULT_EVENT_ID,
} from "@/lib/config/event-defaults";
import {
  getOrganizerEventContent, getPublicEventContent, getPublicRegistrationStatus, selectPublishedContent, toDatabaseFields,
} from "@/lib/content/public-content";
import type { EventAnnouncement, PublicationStatus } from "@/lib/domain/types";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: createClient }));

const event = APPROVED_EVENT_DEFAULTS;
const milestone = APPROVED_MILESTONES_DEFAULTS[0]!;
const sponsor = APPROVED_SPONSORS_DEFAULTS[0]!;
const faq = APPROVED_FAQ_DEFAULTS[0]!;
const announcement: EventAnnouncement = {
  id: "update", eventId: DEFAULT_EVENT_ID, title: "News", body: "Public update", audience: "public",
  publicationStatus: "approved", publishedAt: "2027-01-01T10:00:00Z",
};

function withVariants<T extends { id: string; publicationStatus: PublicationStatus }>(item: T): T[] {
  return [{ ...item, id: "draft", publicationStatus: "draft" }, item, {
    ...item, id: "archived", publicationStatus: "archived",
  }];
}

const bundle = {
  event, milestones: withVariants(milestone), sponsors: withVariants(sponsor), faqs: withVariants(faq),
  announcements: [...withVariants(announcement), { ...announcement, id: "restricted", audience: "judges" as const }],
};

beforeEach(() => createClient.mockReset());

describe("public event content", () => {
  it("only advertises registration when enabled and within the published window", () => {
    const window = {
      ...event, registrationEnabled: true, registrationOpenAt: "2027-01-15T13:00:00-05:00",
      registrationCloseAt: "2027-01-22T13:00:00-05:00",
    };
    expect(getPublicRegistrationStatus(window, true, Date.parse("2027-01-15T17:59:59Z"))).toBe("upcoming");
    expect(getPublicRegistrationStatus(window, true, Date.parse("2027-01-15T18:00:00Z"))).toBe("open");
    expect(getPublicRegistrationStatus(window, true, Date.parse("2027-01-22T18:00:00Z"))).toBe("closed");
    expect(getPublicRegistrationStatus(window, false, Date.parse("2027-01-15T18:00:00Z"))).toBe("upcoming");
    expect(getPublicRegistrationStatus(event, true)).toBe("upcoming");
  });

  it("filters all draft and archived entries, even if the caller sees them as an organizer", () => {
    expect(selectPublishedContent(bundle)).toEqual({
      event, milestones: [milestone], sponsors: [sponsor], faqs: [faq], announcements: [announcement],
    });
    expect(selectPublishedContent({ ...bundle, event: { ...event, status: "draft" } })).toBeNull();
  });

  it("only falls back to the approved default event when no database is configured", async () => {
    createClient.mockResolvedValue(null);
    expect((await getPublicEventContent())?.faqs).toEqual(APPROVED_FAQ_DEFAULTS);
    expect(await getPublicEventContent("different-event")).toBeNull();
  });

  it("selects current records and ignores draft rows even if a database client returns them", async () => {
    const filter = vi.fn();
    const select = vi.fn();
    const published = { ...event, prizeCopy: "Updated prize wording" };
    const draft = {
      name: event.name, termLabel: event.termLabel, tagline: "Upcoming headline",
      heroSummary: event.heroSummary, prizeCopy: "Pending prizes", maizepagesUrl: null, contactEmails: event.contactEmails,
    };
    const rows: Record<string, { data: unknown }> = {
      events: { data: toDatabaseFields({ ...published }) },
      milestones: { data: bundle.milestones.map((row) => toDatabaseFields({ ...row })) },
      sponsors: { data: bundle.sponsors.map((row) => toDatabaseFields({ ...row })) },
      faq_items: { data: bundle.faqs.map((row) => toDatabaseFields({ ...row })) },
      announcements: { data: bundle.announcements.map((row) => toDatabaseFields({ ...row })) },
      event_content_drafts: { data: { copy: toDatabaseFields(draft) } },
    };
    createClient.mockResolvedValue({ from: (table: string) => {
      const result = rows[table];
      const query = Object.assign(Promise.resolve(result), {
        select: (columns: string) => { select(table, columns); return query; },
        order: () => query, maybeSingle: () => Promise.resolve(result),
        eq: (field: string, value: string) => { filter(table, field, value); return query; },
      });
      return query;
    } });

    expect(await getPublicEventContent()).toEqual({
      event: published, milestones: [milestone], sponsors: [sponsor], faqs: [faq], announcements: [announcement],
    });
    expect(filter).toHaveBeenCalledWith("events", "status", "published");
    expect(filter).toHaveBeenCalledWith("announcements", "audience", "public");
    expect(filter).not.toHaveBeenCalledWith("event_content_drafts", expect.anything(), expect.anything());
    filter.mockClear();
    expect(await getOrganizerEventContent()).toEqual({ ...bundle, event: published, eventDraft: draft });
    expect(filter).not.toHaveBeenCalledWith("faq_items", "publication_status", "approved");

    try {
      const kickoffLockedAt = "2027-01-20T17:00:00.527631Z";
      rows.events = { data: toDatabaseFields({ ...published, registrationCloseAt: kickoffLockedAt, kickoffLockedAt }) };
      for (const flag of ["false", "true"]) {
        vi.stubEnv("NEXT_PUBLIC_FEATURE_RESOURCES", flag);
        select.mockClear();
        expect(await getOrganizerEventContent()).toMatchObject({ kickoffLockedAt, event: { registrationCloseAt: kickoffLockedAt } });
        expect(select).toHaveBeenCalledWith("events", expect.stringContaining("kickoff_locked_at"));
        select.mockClear();
        expect((await getPublicEventContent())?.event).not.toHaveProperty("kickoffLockedAt");
        expect(select).not.toHaveBeenCalledWith("events", expect.stringContaining("kickoff_locked_at"));
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("does not substitute static content for a missing configured event or for a storage error", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    const query = { select: () => query, eq: () => query, maybeSingle };
    createClient.mockResolvedValue({ from: () => query });
    expect(await getPublicEventContent()).toBeNull();
    maybeSingle.mockResolvedValue({ data: null, error: { message: "Unavailable" } });
    await expect(getPublicEventContent()).rejects.toThrow("Could not load event.");
  });
});
