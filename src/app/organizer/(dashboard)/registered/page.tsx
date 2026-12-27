import Link from "next/link";
import { Badge, cardClass, linkClass, PageTitle } from "@/components/organizer/ui";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import { loadOrganizerSnapshot } from "@/lib/organizer/data";
import { requireOrganizer } from "@/lib/organizer/guard";
import { buildTeams, filterTeams, PROGRAM_LABELS, TEAM_STATUS_LABELS } from "@/lib/organizer/roster";

export default async function RegisteredTeamsPage() {
  const { supabase } = await requireOrganizer();
  const teams = filterTeams(buildTeams(await loadOrganizerSnapshot(supabase, DEFAULT_EVENT_ID)), {
    status: "completed",
  });
  const participants = teams.reduce((total, team) => total + team.members.length, 0);

  return (
    <>
      <PageTitle title="Registered teams">
        {teams.length} officially registered team{teams.length === 1 ? "" : "s"} · {participants}{" "}
        participant{participants === 1 ? "" : "s"}
      </PageTitle>

      {teams.length === 0 ? (
        <p className={`${cardClass} text-sm text-ink-muted`}>No teams are registered yet.</p>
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
              <p className="mt-1 text-xs text-ink-muted">{formatTeamNumber(team.team_number)}</p>
              <ul className="mt-2 space-y-1 text-sm">
                {team.members.map((member) => (
                  <li key={member.id}>
                    {member.full_name || member.email}{" "}
                    <span className="text-xs text-ink-muted">
                      {PROGRAM_LABELS[member.program_category ?? "undeclared"]}
                      {member.isCaptain && " · Captain"}
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
