import { formatTeamNumber } from "@/lib/domain/eligibility";
import type { OrganizerSnapshot } from "@/lib/organizer/data";
import {
  buildRoster,
  isRegisteredStatus,
  PROGRAM_LABELS,
  TEAM_STATUS_LABELS,
} from "@/lib/organizer/roster";

export const EXPORT_KINDS = ["roster", "cognition_provisioning"] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

function csvCell(value: string): string {
  // Prefix formula triggers so spreadsheets treat participant-supplied text as text.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function toCsv(rows: string[][]): string {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** Rows include the header. Only the fields the PRD requires are ever emitted. */
export function buildExportRows(kind: ExportKind, snapshot: OrganizerSnapshot): string[][] {
  const roster = buildRoster(snapshot);

  if (kind === "cognition_provisioning") {
    // Membership-based, so it matches the registered participant count.
    const profiles = new Map(snapshot.profiles.map((p) => [p.id, p]));
    const registered = new Set(
      snapshot.teams.filter((t) => isRegisteredStatus(t.status)).map((t) => t.id)
    );
    const rows = snapshot.memberships
      .filter((m) => registered.has(m.team_id))
      .flatMap((m) => {
        const profile = profiles.get(m.user_id);
        return profile ? [[profile.full_name, profile.email]] : [];
      })
      .sort((a, b) => a[1]!.localeCompare(b[1]!));
    return [["name", "email"], ...rows];
  }

  return [
    ["name", "verified_email", "program", "team_number", "team_status"],
    ...roster.map((e) => [
      e.fullName,
      e.email,
      PROGRAM_LABELS[e.program],
      e.teamNumber === null ? "" : formatTeamNumber(e.teamNumber),
      TEAM_STATUS_LABELS[e.status],
    ]),
  ];
}
