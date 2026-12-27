import { describe, expect, it } from "vitest";
import { announcementSchema, eventCopySchema, faqSchema, milestoneSchema, sponsorSchema } from "@/lib/content/validation";

const eventCopy = {
  name: "Product Case Competition", termLabel: "Winter A 2027", tagline: "Build it",
  heroSummary: "Build a working product.", prizeCopy: "Thousands of dollars in cash prizes",
  maizepagesUrl: "https://maizepages.umich.edu/event/123", contactEmails: ["organizer@example.com"],
};
const sponsor = { name: "Example partner", tier: "technology_partner", recognitionCopy: "Technology support." };
const milestone = { title: "Info session", displayLabel: "Fri Jan 15 · 1:00 PM ET" };

describe("public content validation", () => {
  it("accepts complete copy, timezone-aware dates, optional links, site logos and publication states", () => {
    expect(eventCopySchema.parse(eventCopy)).toEqual(eventCopy);
    expect(sponsorSchema.parse({ ...sponsor, logoAssetPath: "/logos/example.svg", websiteUrl: "" }).websiteUrl).toBeNull();
    expect(milestoneSchema.parse({
      ...milestone, externalUrl: null, startsAt: "2027-01-15T13:00:00-05:00", publicationStatus: "draft",
    }).startsAt).toBe("2027-01-15T13:00:00-05:00");
    expect(faqSchema.parse({ question: " Question? ", answer: " Answer ", sortOrder: 0, publicationStatus: "archived" }).answer).toBe("Answer");
    expect(announcementSchema.parse({ title: "Update", body: "Details", audience: "judges", publicationStatus: "approved" }).audience).toBe("judges");
  });

  it.each(["javascript:alert(1)", "data:text/html,bad", "//example.com", "https://", "https://user@example.com"])(
    "rejects invalid web links: %s",
    (url) => {
      expect(eventCopySchema.safeParse({ ...eventCopy, maizepagesUrl: url }).success).toBe(false);
      expect(milestoneSchema.safeParse({ ...milestone, externalUrl: url }).success).toBe(false);
      expect(sponsorSchema.safeParse({ ...sponsor, logoAssetPath: url }).success).toBe(false);
    },
  );

  it("rejects empty required text, invalid enums, malformed dates and unrecognized fields", () => {
    expect(eventCopySchema.safeParse({ ...eventCopy, contactEmails: [] }).success).toBe(false);
    expect(eventCopySchema.safeParse({ ...eventCopy, contactEmails: ["not an email"] }).success).toBe(false);
    expect(faqSchema.safeParse({ question: " ", answer: "" }).success).toBe(false);
    expect(sponsorSchema.safeParse({ ...sponsor, tier: "platinum" }).success).toBe(false);
    expect(sponsorSchema.safeParse({ ...sponsor, publicationStatus: "published" }).success).toBe(false);
    expect(announcementSchema.safeParse({ title: "Update", body: "Details", audience: "anyone" }).success).toBe(false);
    expect(milestoneSchema.safeParse({ ...milestone, startsAt: "2027-01-15T13:00:00" }).success).toBe(false);
    expect(milestoneSchema.safeParse({ ...milestone, sortOrder: 1.5 }).success).toBe(false);
    expect(faqSchema.safeParse({ question: "Q", answer: "A", eventId: "another event" }).success).toBe(false);
  });
});
