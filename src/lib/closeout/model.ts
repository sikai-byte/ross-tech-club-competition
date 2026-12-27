import { isSafeHttpsUrl } from "@/lib/finals/model";

export { isSafeHttpsUrl as isCloseoutHttpsUrl };

export const handoffScopes = ["none", "sponsor_read_only", "club_mediated_handoff"] as const;
export const closeoutExports = ["handoff_csv", "archive_json"] as const;

export interface CloseoutSettings {
  survey_url: string | null;
  survey_published: boolean;
  recap_summary: string;
  recap_published: boolean;
  showcase_published: boolean;
  retention_policy_summary: string;
  pii_retention_until: string | null;
  pii_purged_at: string | null;
  event_archived_at: string | null;
  handover_owner: string;
  handover_notes: string;
}

export interface CloseoutTeam {
  id: string;
  team_number: number | null;
  team_name: string;
  showcase_eligible: boolean;
}

export interface HandoffItem {
  team_id: string;
  team_consent_verified: boolean;
  team_consent_note: string;
  team_consent_verified_at: string | null;
  security_review_passed: boolean;
  security_review_note: string;
  security_review_passed_at: string | null;
  agreement_scope_verified: boolean;
  sponsor_repo_access_approved: boolean;
  sponsor_repo_access_scope: typeof handoffScopes[number];
  sponsor_access_granted_at: string | null;
  public_repo_visibility_approved: boolean;
  public_repo_url: string | null;
  handoff_notes: string;
}

interface ShowcaseProduct {
  product_title: string;
  approved_summary: string;
  award_label: string;
  walkthrough_url: string | null;
  demo_url: string | null;
  public_repo_url: string | null;
}

export interface ShowcaseEntry extends ShowcaseProduct {
  team_id: string;
  team_consented: boolean;
  organizer_approved: boolean;
  display_order: number;
}

export interface CloseoutState {
  settings: CloseoutSettings | null;
  teams: CloseoutTeam[];
  handoff_items: HandoffItem[];
  showcase_entries: ShowcaseEntry[];
  rollover_events: { slug: string; name: string; status: string }[];
  audit_summary: { action: string; created_at: string }[];
}

export interface PublicCloseout {
  showcase_published: boolean;
  recap_summary: string | null;
  survey_url: string | null;
  entries: (ShowcaseProduct & Pick<CloseoutTeam, "team_number" | "team_name">)[];
}

export const emptyPublicCloseout: PublicCloseout = {
  showcase_published: false, recap_summary: null, survey_url: null, entries: [],
};

export function handoffRows(state: CloseoutState) {
  const teams = new Map(state.teams.map((team) => [team.id, team]));
  return state.handoff_items.flatMap((item) => {
    const team = teams.get(item.team_id);
    if (!team) return [];
    return [{
      team_number: team.team_number,
      team_consent_verified: item.team_consent_verified,
      team_consent_verified_at: item.team_consent_verified_at,
      security_review_passed: item.security_review_passed,
      security_review_passed_at: item.security_review_passed_at,
      agreement_scope_verified: item.agreement_scope_verified,
      sponsor_repo_access_approved: item.sponsor_repo_access_approved,
      sponsor_repo_access_scope: item.sponsor_repo_access_scope,
      sponsor_access_granted_at: item.sponsor_access_granted_at,
      public_repo_visibility_approved: item.public_repo_visibility_approved,
    }];
  });
}

const handoffColumns = [
  "team_number", "team_consent_verified", "team_consent_verified_at", "security_review_passed",
  "security_review_passed_at", "agreement_scope_verified", "sponsor_repo_access_approved",
  "sponsor_repo_access_scope", "sponsor_access_granted_at", "public_repo_visibility_approved",
] as const;

export function closeoutCsvCell(value: string | number | boolean | null): string {
  const raw = String(value ?? "");
  const safe = /^(?:\s*[=+\-@＝＋－＠]|[\t\r\n])/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function buildHandoffCsv(state: CloseoutState): string {
  return [handoffColumns.join(","), ...handoffRows(state).map((row) =>
    handoffColumns.map((key) => closeoutCsvCell(row[key])).join(","))].join("\r\n") + "\r\n";
}

export function buildOperationalArchive(state: CloseoutState) {
  const settings = state.settings;
  return {
    settings: settings && {
      survey_published: settings.survey_published,
      recap_published: settings.recap_published,
      showcase_published: settings.showcase_published,
      pii_retention_until: settings.pii_retention_until,
      pii_purged_at: settings.pii_purged_at,
      event_archived_at: settings.event_archived_at,
    },
    roster: state.teams.flatMap((team) => team.team_number === null ? [] : [{
      team_number: team.team_number, showcase_eligible: team.showcase_eligible,
    }]),
    handoff_items: handoffRows(state),
    showcase_entries: state.showcase_entries.map(({ team_id, team_consented, organizer_approved, display_order }) => ({
      team_number: state.teams.find((team) => team.id === team_id)?.team_number ?? null,
      team_consented, organizer_approved, display_order,
    })),
    rollover_events: state.rollover_events.map(({ slug, status }) => ({ slug, status })),
    audit_summary: state.audit_summary.map(({ action, created_at }) => ({ action, created_at })),
  };
}
