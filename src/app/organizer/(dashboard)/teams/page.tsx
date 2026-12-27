import Link from "next/link";
import {
  Badge,
  buttonClass,
  cardClass,
  Flash,
  inputClass,
  linkClass,
  PageTitle,
  Select,
} from "@/components/organizer/ui";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import { loadOrganizerSnapshot } from "@/lib/organizer/data";
import { requireOrganizer } from "@/lib/organizer/guard";
import {
  ACTION_LABELS,
  buildTeams,
  filterTeams,
  PROGRAM_FILTER_OPTIONS,
  TEAM_STATUS_LABELS,
  type RosterFilters,
} from "@/lib/organizer/roster";

export default async function TeamsPage({
  searchParams,
}: {
  searchParams: Promise<RosterFilters & { error?: string }>;
}) {
  const { supabase } = await requireOrganizer();
  const filters = await searchParams;
  const all = buildTeams(await loadOrganizerSnapshot(supabase, DEFAULT_EVENT_ID));
  const teams = filterTeams(all, filters);
  const statuses: [string, string][] = [
    ...Object.entries(TEAM_STATUS_LABELS).filter(([key]) => key !== "no_team"),
    ["completed", "Completed (registered or locked)"],
  ];

  return (
    <>
      <PageTitle title="Teams">
        {teams.length} of {all.length} teams
      </PageTitle>
      <Flash error={filters.error} />

      <form method="get" className={`${cardClass} mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5`}>
        <label className="text-xs font-semibold text-ross-navy sm:col-span-2 lg:col-span-5">
          Search team or member
          <input type="search" name="q" defaultValue={filters.q ?? ""} className={`mt-1 ${inputClass}`} />
        </label>
        <Select name="program" label="Member program" value={filters.program} options={PROGRAM_FILTER_OPTIONS} />
        <Select name="status" label="Status" value={filters.status} options={statuses} />
        <Select
          name="action"
          label="Outstanding action"
          value={filters.action}
          options={(["team_review", "incomplete_team", "pending_invitation"] as const).map((key) => [
            key,
            ACTION_LABELS[key],
          ])}
        />
        <div className="flex items-end gap-3 lg:col-span-2">
          <button type="submit" className={buttonClass}>
            Apply
          </button>
          <Link href="/organizer/teams" className={`${linkClass} py-2 text-sm`}>
            Clear
          </Link>
        </div>
      </form>

      {teams.length === 0 ? (
        <p className={`${cardClass} text-sm text-ink-muted`}>No teams match these filters.</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {teams.map((team) => (
            <li key={team.id} className={cardClass}>
              <div className="flex items-start justify-between gap-2">
                <Link href={`/organizer/teams/${team.id}`} className={linkClass}>
                  {team.name}
                </Link>
                <Badge>{TEAM_STATUS_LABELS[team.status]}</Badge>
              </div>
              <p className="mt-1 text-xs text-ink-muted">
                {formatTeamNumber(team.team_number)} · {team.members.length}/4 members
              </p>
              {team.blockers.length > 0 && (
                <p className="mt-2 text-xs font-medium text-red-800">
                  {team.blockers.length} eligibility issue{team.blockers.length > 1 ? "s" : ""}
                </p>
              )}
              {team.actions.length > 0 && (
                <p className="mt-2 flex flex-wrap gap-1">
                  {team.actions.map((action) => (
                    <Badge key={action}>{ACTION_LABELS[action]}</Badge>
                  ))}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
