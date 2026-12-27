import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  InvitationStatus,
  MembershipRole,
  ProgramCategory,
  RoleType,
  TeamStatus,
} from "@/lib/domain/types";

/** PostgREST caps responses at `max_rows` (supabase/config.toml), so large reads are paged. */
const PAGE_SIZE = 1000;

export interface EventSettingsRow {
  registration_enabled: boolean;
  registration_open_at: string | null;
  registration_close_at: string | null;
  max_registered_participants: number | null;
}

export interface ProfileRow {
  id: string;
  email: string;
  full_name: string;
  program_category: ProgramCategory | null;
  discoverable_opt_in: boolean;
}

export interface RoleRow {
  user_id: string;
  role: RoleType;
  granted_at: string;
  revoked_at: string | null;
}

export interface TeamRow {
  id: string;
  team_number: number | null;
  name: string;
  status: TeamStatus;
}

export interface MembershipRow {
  team_id: string;
  user_id: string;
  member_role: MembershipRole;
}

export interface InvitationRow {
  id: string;
  team_id: string;
  direction: "team_invite" | "join_request";
  invitee_email: string;
  status: InvitationStatus;
  expires_at: string;
}

export interface OrganizerSnapshot {
  event: EventSettingsRow;
  profiles: ProfileRow[];
  roles: RoleRow[];
  teams: TeamRow[];
  /** Accepted memberships only. */
  memberships: MembershipRow[];
  invitations: InvitationRow[];
  /** Users who accepted an approved binding agreement for the event. */
  agreementUserIds: string[];
}

interface PageResult {
  data: unknown;
  error: { message: string } | null;
}

async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<PageResult>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`Organizer query failed: ${error.message}`);
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) return rows;
  }
}

export async function loadOrganizerSnapshot(
  supabase: SupabaseClient,
  eventId: string
): Promise<OrganizerSnapshot> {
  const [event, profiles, roles, teams, memberships, invitations, acceptances] = await Promise.all([
    supabase
      .from("events")
      .select("registration_enabled, registration_open_at, registration_close_at, max_registered_participants")
      .eq("id", eventId)
      .single(),
    fetchAll<ProfileRow>((from, to) =>
      supabase
        .from("profiles")
        .select("id, email, full_name, program_category, discoverable_opt_in")
        .order("id")
        .range(from, to)
    ),
    fetchAll<RoleRow>((from, to) =>
      supabase
        .from("role_assignments")
        .select("user_id, role, granted_at, revoked_at")
        .eq("event_id", eventId)
        .order("id")
        .range(from, to)
    ),
    fetchAll<TeamRow>((from, to) =>
      supabase
        .from("teams")
        .select("id, team_number, name, status")
        .eq("event_id", eventId)
        .order("id")
        .range(from, to)
    ),
    fetchAll<MembershipRow>((from, to) =>
      supabase
        .from("team_memberships")
        .select("team_id, user_id, member_role")
        .eq("event_id", eventId)
        .eq("status", "accepted")
        .order("id")
        .range(from, to)
    ),
    fetchAll<InvitationRow>((from, to) =>
      supabase
        .from("team_invitations")
        .select("id, team_id, direction, invitee_email, status, expires_at")
        .eq("event_id", eventId)
        .eq("status", "pending")
        .order("id")
        .range(from, to)
    ),
    fetchAll<{ user_id: string }>((from, to) =>
      supabase
        .from("agreement_acceptances")
        .select("user_id, agreements!inner(is_binding, publication_status)")
        .eq("event_id", eventId)
        .eq("agreements.is_binding", true)
        .eq("agreements.publication_status", "approved")
        .order("id")
        .range(from, to)
    ),
  ]);

  if (event.error) throw new Error(`Organizer query failed: ${event.error.message}`);

  return {
    event: event.data as EventSettingsRow,
    profiles,
    roles,
    teams,
    memberships,
    // Expiry does not update the stored status.
    invitations: invitations.filter((i) => Date.parse(i.expires_at) > Date.now()),
    agreementUserIds: acceptances.map((row) => row.user_id),
  };
}
