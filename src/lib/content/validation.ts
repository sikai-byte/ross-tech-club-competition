import { z } from "zod";
import { isLogoSource, isWebUrl } from "@/lib/content/links";

export const publicationStatuses = ["draft", "approved", "archived"] as const;
export const sponsorTiers = ["technology_partner", "title", "gold", "silver", "supporting"] as const;
export const announcementAudiences = ["public", "participants", "registered_teams", "finalists", "judges"] as const;

const text = z.string().trim().min(1, "Enter a value.");
const optionalText = z.string().trim().nullable().transform((value) => value || null);
const nullableUrl = (check: (value: string) => boolean, message: string) =>
  optionalText.refine((value) => value === null || check(value), message);
const webUrl = nullableUrl(isWebUrl, "Enter an HTTP or HTTPS URL.");
const logoSource = nullableUrl(isLogoSource, "Enter an HTTP(S) URL or a site path starting with /.");
const timestamp = optionalText.refine(
  (value) => value === null || z.string().datetime({ offset: true }).safeParse(value).success,
  "Enter an ISO date and time with a timezone offset."
);
const sortOrder = z.number().int().min(-2147483648).max(2147483647);
const publicationStatus = z.enum(publicationStatuses);

export const eventCopySchema = z.object({
  name: text,
  termLabel: text,
  tagline: text,
  heroSummary: text,
  prizeCopy: text,
  maizepagesUrl: webUrl,
  contactEmails: z.array(z.string().trim().email()).min(1, "Enter at least one contact email."),
  registrationEnabled: z.boolean().optional(),
  registrationOpenAt: timestamp.optional(),
  registrationCloseAt: timestamp.optional(),
  maxRegisteredParticipants: z.number().int().positive().max(2147483647).nullable().optional(),
  waitlistEnabled: z.boolean().optional(),
}).strict().refine(
  ({ registrationOpenAt, registrationCloseAt }) => !registrationOpenAt || !registrationCloseAt
    || Date.parse(registrationCloseAt) > Date.parse(registrationOpenAt),
  { path: ["registrationCloseAt"], message: "Registration must close after it opens." }
);

export const milestoneSchema = z.object({
  title: text,
  startsAt: timestamp.optional(),
  endsAt: timestamp.optional(),
  displayLabel: text,
  location: optionalText.optional(),
  externalUrl: webUrl.optional(),
  sortOrder: sortOrder.optional(),
  publicationStatus: publicationStatus.optional(),
}).strict();

export const sponsorSchema = z.object({
  name: text,
  tier: z.enum(sponsorTiers),
  recognitionCopy: text,
  websiteUrl: webUrl.optional(),
  logoAssetPath: logoSource.optional(),
  sortOrder: sortOrder.optional(),
  publicationStatus: publicationStatus.optional(),
}).strict();

export const faqSchema = z.object({
  question: text,
  answer: text,
  sortOrder: sortOrder.optional(),
  publicationStatus: publicationStatus.optional(),
}).strict();

export const announcementSchema = z.object({
  title: text,
  body: text,
  audience: z.enum(announcementAudiences).optional(),
  publicationStatus: publicationStatus.optional(),
}).strict();

export type EventCopy = z.output<typeof eventCopySchema>;
