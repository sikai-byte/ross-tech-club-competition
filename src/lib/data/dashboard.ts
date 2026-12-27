import type { AuthenticatedContext } from "@/lib/auth/session";
import { APPROVED_MILESTONES_DEFAULTS, DEFAULT_EVENT_ID, filterApprovedMilestones } from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import type { EventMilestone, TeamStatus } from "@/lib/domain/types";
import { createServerSupabaseClient } from "@/lib/supabase/server";

interface DashboardTeam {
  name: string;
  teamNumber: number | null;
  memberCount: number;
  status: TeamStatus;
}

interface DashboardData {
  team: DashboardTeam | null;
  registrationOpen: boolean;
  teamDiscoveryEnabled: boolean;
  milestones: EventMilestone[];
  announcements: { id: string; title: string; body: string }[];
}

export function formatEasternTime(timestamp: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Detroit",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(timestamp)) + " ET";
}

export async function loadDashboardData(ctx: AuthenticatedContext): Promise<DashboardData> {
  const { registrationEnabled, teamDiscoveryEnabled } = getFeatureFlags();
  if (ctx.synthetic) {
    return {
      team: { name: "Maize Builders (Synthetic)", teamNumber: null, memberCount: 2, status: "forming" },
      registrationOpen: true,
      teamDiscoveryEnabled,
      milestones: filterApprovedMilestones(APPROVED_MILESTONES_DEFAULTS),
      announcements: [],
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Dashboard data is unavailable.");

  const participant = ctx.roles.includes("participant");
  const [event, membership, milestones, announcements] = await Promise.all([
    supabase.from("events").select("registration_enabled, registration_open_at, registration_close_at")
      .eq("id", DEFAULT_EVENT_ID).maybeSingle(),
    participant ? supabase.from("team_memberships").select("team_id")
      .eq("event_id", DEFAULT_EVENT_ID).eq("user_id", ctx.userId).eq("status", "accepted").maybeSingle()
      : { data: null, error: null },
    supabase.from("milestones").select("id, title, starts_at, ends_at, display_label, location, external_url, sort_order")
      .eq("event_id", DEFAULT_EVENT_ID).eq("publication_status", "approved").order("sort_order"),
    supabase.from("announcements").select("id, title, body").eq("event_id", DEFAULT_EVENT_ID)
      .eq("publication_status", "approved").in("audience", participant ? ["public", "participants"] : ["public"])
      .order("published_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }),
  ]);

  if (event.error || membership.error || milestones.error || announcements.error) {
    throw new Error("Unable to load your dashboard.");
  }

  let team: DashboardTeam | null = null;
  if (membership.data) {
    const teamId = membership.data.team_id;
    const [teamRow, members] = await Promise.all([
      supabase.from("teams").select("name, team_number, status")
        .eq("id", teamId).eq("event_id", DEFAULT_EVENT_ID).neq("status", "withdrawn").maybeSingle(),
      supabase.from("team_memberships").select("id", { count: "exact", head: true })
        .eq("team_id", teamId).eq("event_id", DEFAULT_EVENT_ID).eq("status", "accepted"),
    ]);
    if (teamRow.error || members.error) throw new Error("Unable to load your team status.");

    if (teamRow.data) {
      team = {
        name: teamRow.data.name,
        teamNumber: teamRow.data.team_number,
        memberCount: members.count ?? 0,
        status: teamRow.data.status,
      };
    }
  }

  const now = Date.now();
  const registrationOpen = registrationEnabled && Boolean(event.data?.registration_enabled
    && (!event.data.registration_open_at || Date.parse(event.data.registration_open_at) <= now)
    && (!event.data.registration_close_at || Date.parse(event.data.registration_close_at) >= now));

  const milestoneRows = milestones.data;
  const approvedMilestones: EventMilestone[] = milestoneRows?.length
    ? milestoneRows.map((row) => ({
        id: row.id,
        eventId: DEFAULT_EVENT_ID,
        title: row.title,
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        displayLabel: row.display_label,
        location: row.location,
        externalUrl: row.external_url,
        sortOrder: row.sort_order,
        publicationStatus: "approved",
      }))
    : filterApprovedMilestones(APPROVED_MILESTONES_DEFAULTS);

  return {
    team,
    registrationOpen,
    teamDiscoveryEnabled,
    milestones: approvedMilestones,
    announcements: announcements.data ?? [],
  };
}
