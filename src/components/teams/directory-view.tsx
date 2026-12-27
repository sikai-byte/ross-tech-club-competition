import { ActionForm } from "@/components/teams/action-form";
import {
  buttonClass,
  Card,
  inputClass,
  labelClass,
  secondaryButtonClass,
} from "@/components/teams/ui";
import { inviteFromDirectory, requestToJoin, setDirectoryListing } from "@/lib/teams/actions";
import { formatProgram } from "@/lib/teams/status";
import type { TeamDirectory, TeamWorkspace } from "@/lib/teams/types";

export function DirectoryView({
  workspace,
  directory,
  teamActions,
}: {
  workspace: TeamWorkspace;
  directory: TeamDirectory;
  teamActions: boolean;
}) {
  const { listing, team, registration } = workspace;
  const canInvite =
    teamActions &&
    team?.isCaptain === true &&
    team.status === "forming" &&
    team.members.length < 4 &&
    !registration.closed;
  const canRequest = teamActions && !team && !registration.closed;

  return (
    <div className="space-y-5">
      <Card title="Your team-finder profile">
        <p className="text-sm text-ink-muted">
          {listing.optedIn
            ? "You are listed. Verified participants see your name, program and only what you tick below. Your email is never shown."
            : "You are not listed. Opting in shows your name, program and only what you tick below to verified participants. Your email is never shown."}
        </p>
        {!listing.profileComplete && !listing.optedIn ? (
          <p className="text-sm font-semibold text-ross-navy">
            Add your name and degree program to your profile before joining the team finder.
          </p>
        ) : (
          <>
            <ActionForm action={setDirectoryListing} fields={{ optIn: "true" }} className="space-y-3">
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" name="showBio" defaultChecked={listing.showBio} />
                Show my bio
              </label>
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" name="showSkills" defaultChecked={listing.showSkills} />
                Show my skills
              </label>
              <label className={labelClass}>
                Availability (optional, shown if filled in)
                <input
                  name="availability"
                  maxLength={200}
                  defaultValue={listing.availability ?? ""}
                  className={inputClass}
                />
              </label>
              <button className={buttonClass}>
                {listing.optedIn ? "Save" : "Join the team finder"}
              </button>
            </ActionForm>
            {listing.optedIn && (
              <ActionForm action={setDirectoryListing} fields={{ optIn: "false" }}>
                <button className={secondaryButtonClass}>Opt out of discovery</button>
              </ActionForm>
            )}
          </>
        )}
      </Card>

      <Card title="Teams with open seats">
        {directory.teams.length === 0 ? (
          <p className="text-sm text-ink-muted">No teams are listed right now.</p>
        ) : (
          <ul className="divide-y divide-surface-border">
            {directory.teams.map((entry) => (
              <li key={entry.teamId} className="flex flex-wrap items-start gap-3 py-3">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold text-ross-navy">{entry.name}</p>
                  <p className="text-xs text-ink-muted">
                    {entry.openSeats} open {entry.openSeats === 1 ? "seat" : "seats"}
                    {entry.rolesSought && ` · Looking for: ${entry.rolesSought}`}
                  </p>
                  {entry.description && <p className="mt-1 text-ink">{entry.description}</p>}
                </div>
                {entry.requested ? (
                  <span className="text-xs font-semibold text-ink-muted">Request sent</span>
                ) : (
                  canRequest && (
                    <ActionForm action={requestToJoin} fields={{ teamId: entry.teamId }}>
                      <button className={secondaryButtonClass}>Request to join</button>
                    </ActionForm>
                  )
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Students looking for a team">
        {directory.students.length === 0 ? (
          <p className="text-sm text-ink-muted">No students are listed right now.</p>
        ) : (
          <ul className="divide-y divide-surface-border">
            {directory.students.map((student) => (
              <li key={student.userId} className="flex flex-wrap items-start gap-3 py-3">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold text-ross-navy">{student.name}</p>
                  <p className="text-xs text-ink-muted">
                    {formatProgram(student.program)}
                    {student.availability && ` · Available: ${student.availability}`}
                  </p>
                  {student.bio && <p className="mt-1 text-ink">{student.bio}</p>}
                  {student.skills.length > 0 && (
                    <p className="mt-1 text-xs text-ink-muted">
                      Skills: {student.skills.join(", ")}
                    </p>
                  )}
                </div>
                {canInvite && (
                  <ActionForm
                    action={inviteFromDirectory}
                    fields={{ teamId: team.id, userId: student.userId }}
                  >
                    <button className={secondaryButtonClass}>Invite to team</button>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
