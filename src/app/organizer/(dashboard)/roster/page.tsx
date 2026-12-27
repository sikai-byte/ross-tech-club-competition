import Link from "next/link";
import {
  Badge,
  buttonClass,
  cardClass,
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
  buildRoster,
  filterRoster,
  PROGRAM_LABELS,
  TEAM_STATUS_LABELS,
  type RosterFilters,
} from "@/lib/organizer/roster";

export default async function RosterPage({ searchParams }: { searchParams: Promise<RosterFilters> }) {
  const { supabase } = await requireOrganizer();
  const filters = await searchParams;
  const snapshot = await loadOrganizerSnapshot(supabase, DEFAULT_EVENT_ID);
  const all = buildRoster(snapshot);
  const rows = filterRoster(all, filters);
  // buildRoster lists members of withdrawn teams as "no_team", so neither filter offers them.
  const teams = snapshot.teams
    .filter((t) => t.status !== "withdrawn")
    .sort((a, b) => a.name.localeCompare(b.name));
  const statuses = Object.entries(TEAM_STATUS_LABELS).filter(([key]) => key !== "withdrawn");

  return (
    <>
      <PageTitle title="Roster">
        {rows.length} of {all.length} participants
      </PageTitle>

      <form method="get" className={`${cardClass} mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6`}>
        <label className="text-xs font-semibold text-ross-navy sm:col-span-2 lg:col-span-6">
          Search name, email or team
          <input type="search" name="q" defaultValue={filters.q ?? ""} className={`mt-1 ${inputClass}`} />
        </label>
        <Select name="program" label="Program" value={filters.program} options={Object.entries(PROGRAM_LABELS)} />
        <Select
          name="team"
          label="Team"
          value={filters.team}
          options={teams.map((t) => [t.id, t.name])}
        />
        <Select name="status" label="Status" value={filters.status} options={statuses} />
        <Select name="action" label="Outstanding action" value={filters.action} options={Object.entries(ACTION_LABELS)} />
        <div className="flex items-end gap-3 lg:col-span-2">
          <button type="submit" className={buttonClass}>
            Apply
          </button>
          <Link href="/organizer/roster" className={`${linkClass} py-2 text-sm`}>
            Clear
          </Link>
        </div>
      </form>

      {rows.length === 0 ? (
        <p className={`${cardClass} text-sm text-ink-muted`}>No participants match these filters.</p>
      ) : (
        <ul className="divide-y divide-surface-border rounded-xl border border-surface-border bg-white">
          {rows.map((row) => (
            <li key={row.userId} className="grid gap-2 p-4 text-sm md:grid-cols-[2fr_1fr_1.5fr_2fr]">
              <div className="min-w-0">
                <p className="font-semibold text-ink">{row.fullName || "(no name yet)"}</p>
                <p className="break-all text-xs text-ink-muted">{row.email}</p>
              </div>
              <p>{PROGRAM_LABELS[row.program]}</p>
              <p>
                {row.teamId ? (
                  <Link href={`/organizer/teams/${row.teamId}`} className={linkClass}>
                    {row.teamName}
                    {row.teamNumber !== null && ` · ${formatTeamNumber(row.teamNumber)}`}
                  </Link>
                ) : null}
                <span className="block text-xs text-ink-muted">{TEAM_STATUS_LABELS[row.status]}</span>
              </p>
              <p className="flex flex-wrap items-start gap-1">
                {row.actions.map((action) => (
                  <Badge key={action}>{ACTION_LABELS[action]}</Badge>
                ))}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
