import { z } from "zod";
import { MBA_PROGRAM_CATEGORIES, matchesMastersProgram, ROSS_MASTERS_PROGRAMS } from "@/lib/domain/programs";
import type { ProgramCategory } from "@/lib/domain/types";

export const MATERIAL_KINDS = {
  case_packet: "Case packet",
  rubric: "Judging rubric",
  schema: "Dataset schema",
  sample_dataset: "Sample dataset",
  full_dataset: "Full dataset",
} as const;

export const AUDIENCES = {
  public: "Public",
  participants: "Eligible participants",
  registered_teams: "Registered teams",
  finalists: "Finalists",
  judges: "Judges",
} as const;

export const MAX_MATERIAL_BYTES = 3 * 1024 * 1024;
export const MAX_FORM_BYTES = MAX_MATERIAL_BYTES + 64 * 1024;

export const DEVIN_STATUSES = {
  not_requested: "Not requested",
  invited: "Invited",
  active: "Active",
  issue: "Access issue",
} as const;

export type DevinStatus = keyof typeof DEVIN_STATUSES;

export interface Material {
  id: string;
  kind: keyof typeof MATERIAL_KINDS;
  version: number;
  title: string;
  update_note: string;
  filename: string;
  audience: keyof typeof AUDIENCES;
  state: "draft" | "approved" | "archived";
  release_at: string | null;
  uploaded_at: string;
}

export interface Onboarding {
  instructions: string;
  access_url: string;
  acceptable_use: string;
  office_hours: string;
  office_hours_url: string | null;
  updated_at: string;
  release_at: string | null;
}

export interface KickoffTeam {
  name: string;
  team_number: number;
  status: "registered" | "locked";
  members: { id: string; name: string; program_category: ProgramCategory | null; program_detail: string | null }[];
}

export interface KickoffData {
  materials: Material[];
  onboarding: Onboarding | null;
  onboarding_draft: Onboarding | null;
  onboarding_scheduled_at: string | null;
  devin_status: DevinStatus | null;
  provisioning: { id: string; name: string; team_number: number; status: DevinStatus }[] | null;
  team: KickoffTeam | null;
  next_milestone: { title: string; starts_at: string | null; location: string | null } | null;
  lock: { locked_at: string | null; registered_count: number; locked_count: number } | null;
  finalist_teams: { id: string; name: string; team_number: number; finalist: boolean }[] | null;
}

const httpsUrl = z.string().trim().max(2000).url().refine((value) => {
  try {
    const url = new URL(value);
    return value.startsWith("https://") && !url.username && !url.password;
  } catch {
    return false;
  }
});

export const uploadFields = z.object({
  kind: z.enum(["case_packet", "rubric", "schema", "sample_dataset", "full_dataset"]),
  audience: z.enum(["public", "participants", "registered_teams", "finalists", "judges"]),
  title: z.string().trim().min(1).max(120),
  update_note: z.string().trim().max(1000),
  synthetic: z.literal("on"),
}).refine(({ kind, audience }) => kind !== "full_dataset" || audience !== "public");

export const onboardingFields = z.object({
  instructions: z.string().trim().min(1).max(4000),
  access_url: httpsUrl,
  acceptable_use: z.string().trim().min(1).max(4000),
  office_hours: z.string().trim().max(2000),
  office_hours_url: z.union([z.literal(""), httpsUrl]),
});

const easternParts = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Detroit", dateStyle: "short", timeStyle: "short",
});

export function parseEasternRelease(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const local = Date.parse(value + "Z");
  if (!Number.isFinite(local)) return null;
  const valid = [4, 5].map((offset) => new Date(local + offset * 3_600_000))
    .filter((instant) => easternParts.format(instant).replace(" ", "T") === value);
  return valid.length === 1 ? valid[0]!.toISOString() : null;
}

export function safeFilename(value: string) {
  return value.replace(/[^A-Za-z0-9._ -]/g, "_").trim().slice(0, 160).replace(/^\.+/, "") || "material";
}

export function participantProgram({ program_category, program_detail }: KickoffTeam["members"][number]) {
  if (program_category === MBA_PROGRAM_CATEGORIES[0]) return "Full-Time MBA";
  if (program_category === "remote_mba") return "Remote MBA";
  if (program_category === "weekend_mba") return "Weekend MBA";
  if (program_category === "one_year_masters") {
    return ROSS_MASTERS_PROGRAMS.find((name) => matchesMastersProgram(name, program_detail)) ?? "Program not listed";
  }
  return "Program not listed";
}
