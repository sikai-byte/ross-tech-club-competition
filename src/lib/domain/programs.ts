import type { ProgramCategory } from "@/lib/domain/types";

export const MBA_PROGRAM_CATEGORIES = ["mba", "remote_mba", "weekend_mba"] as const;

export const PROGRAM_CATEGORY_LABELS: Record<ProgramCategory, string> = {
  mba: "MBA",
  remote_mba: "Remote MBA",
  weekend_mba: "Weekend MBA",
  one_year_masters: "One-year master's",
  other_needs_review: "Other / needs review",
};

export const ROSS_MASTERS_PROGRAMS = [
  "Master of Management (MM)",
  "Master of Accounting (MAcc)",
  "Master of Supply Chain Management (MSCM)",
  "Master of Business Analytics (MBAn)",
];

export function matchesMastersProgram(label: string, detail: string | null) {
  return label === detail || label.split(" (")[0] === detail;
}
