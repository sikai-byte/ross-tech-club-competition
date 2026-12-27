import Link from "next/link";
import { ActionForm } from "@/components/teams/action-form";
import {
  buttonClass,
  Card,
  inputClass,
  labelClass,
  secondaryButtonClass,
  StatusCard,
} from "@/components/teams/ui";
import {
  cancelInvitation,
  cancelRegistrationRequest,
  createTeam,
  inviteByEmail,
  leaveTeam,
  removeMember,
  requestRegistration,
  respondToInvitation,
  transferCaptaincy,
  updateTeamListing,
  withdrawTeam,
} from "@/lib/teams/actions";
import { formatEasternTime, formatProgram } from "@/lib/teams/status";
import type { MyTeam, TeamWorkspace } from "@/lib/teams/types";

export function TeamView({
  workspace,
  directory,
}: {
  workspace: TeamWorkspace;
  directory: boolean;
}) {
  const { team, registration, invitations } = workspace;

  return (
    <div className="space-y-5">
      <StatusCard workspace={workspace} />
      {registration.closesAt && (
        <p className="text-sm text-ink-muted">
          {registration.closed ? "Registration closed" : "Registration closes"}{" "}
          {formatEasternTime(registration.closesAt)}. Joining, leaving and roster changes stop at
          this time.
        </p>
      )}

      {invitations.length > 0 && (
        <Card title="Invitations and requests">
          <ul className="divide-y divide-surface-border">
            {invitations.map((invitation) => (
              <li key={invitation.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold text-ross-navy">{invitation.teamName}</p>
                  <p className="text-xs text-ink-muted">
                    {invitation.direction === "team_invite"
                      ? "Invited you to join"
                      : "You asked to join"}{" "}
                    · {invitation.memberCount}/4 members · expires{" "}
                    {formatEasternTime(invitation.expiresAt)}
                  </p>
                </div>
                {invitation.direction === "team_invite" ? (
                  <ActionForm
                    action={respondToInvitation}
                    fields={{ invitationId: invitation.id }}
                    className="flex gap-2"
                  >
                    {!team && !registration.closed && (
                      <button name="response" value="accept" className={buttonClass}>
                        Accept
                      </button>
                    )}
                    <button name="response" value="decline" className={secondaryButtonClass}>
                      Decline
                    </button>
                  </ActionForm>
                ) : (
                  <ActionForm action={cancelInvitation} fields={{ invitationId: invitation.id }}>
                    <button className={secondaryButtonClass}>Cancel request</button>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {team ? (
        <TeamDetails workspace={workspace} team={team} />
      ) : (
        !registration.closed && (
          <Card title="Create a team">
            <p className="text-sm text-ink-muted">
              You become the captain. Teams need four members to register.
              {directory && (
                <>
                  {" "}
                  Or{" "}
                  <Link href="/find-teammates" className="font-semibold text-ross-navy underline">
                    find a team to join
                  </Link>
                  .
                </>
              )}
            </p>
            <ActionForm action={createTeam} className="flex flex-wrap items-end gap-3">
              <label className={`${labelClass} min-w-0 flex-1`}>
                Team name
                <input name="name" required maxLength={80} className={inputClass} />
              </label>
              <button className={buttonClass}>Create team</button>
            </ActionForm>
          </Card>
        )
      )}
    </div>
  );
}

function TeamDetails({ workspace, team }: { workspace: TeamWorkspace; team: MyTeam }) {
  const { registration, userId } = workspace;
  const fields = { teamId: team.id };
  const forming = team.status === "forming";
  const editable = forming && !registration.closed;
  const openSeats = 4 - team.members.length;

  return (
    <>
      <Card title={team.name}>
        <ul className="divide-y divide-surface-border">
          {team.members.map((member) => (
            <li key={member.userId} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-[12rem] flex-1 text-sm">
                <p className="font-semibold text-ross-navy">
                  {member.name || "Name not added yet"}
                  {member.userId === userId && " (you)"}
                </p>
                <p className="text-xs text-ink-muted">
                  {member.role === "captain" ? "Captain" : "Member"} ·{" "}
                  {formatProgram(member.program)} ·{" "}
                  {member.agreementAccepted ? "Agreement accepted" : "Agreement not accepted"}
                </p>
              </div>
              {team.isCaptain && member.userId !== userId && team.status !== "locked" && (
                <div className="flex gap-2">
                  <ActionForm
                    action={transferCaptaincy}
                    fields={{ ...fields, userId: member.userId }}
                  >
                    <button className={secondaryButtonClass}>Make captain</button>
                  </ActionForm>
                  {editable && (
                    <ActionForm action={removeMember} fields={{ ...fields, userId: member.userId }}>
                      <button className={secondaryButtonClass}>Remove</button>
                    </ActionForm>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
        {forming && openSeats > 0 && (
          <p className="text-sm text-ink-muted">
            {openSeats} open {openSeats === 1 ? "seat" : "seats"}.
          </p>
        )}

        {forming && team.blockers.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold text-ross-navy">Before you can register</h3>
            <ul className="mt-1 list-disc pl-5 text-sm text-ink-muted">
              {team.blockers.map((blocker) => (
                <li key={blocker}>{blocker}</li>
              ))}
            </ul>
          </div>
        )}

        {team.isCaptain && editable && (
          <ActionForm action={requestRegistration} fields={fields}>
            <button
              className={buttonClass}
              disabled={
                team.blockers.filter(
                  (b) => !(registration.waitlist && b === "Registration capacity has been reached.")
                ).length > 0
              }
            >
              Request registration
            </button>
          </ActionForm>
        )}
        {team.isCaptain && team.status === "pending_review" && !registration.closed && (
          <ActionForm action={cancelRegistrationRequest} fields={fields}>
            <button className={secondaryButtonClass}>Cancel registration request</button>
          </ActionForm>
        )}
      </Card>

      {team.isCaptain && editable && (
        <>
          <Card title="Invite a student">
            {openSeats > 0 ? (
              <ActionForm
                action={inviteByEmail}
                fields={fields}
                className="flex flex-wrap items-end gap-3"
              >
                <label className={`${labelClass} min-w-0 flex-1`}>
                  @umich.edu email
                  <input name="email" type="email" required className={inputClass} />
                </label>
                <button className={buttonClass}>Send invitation</button>
              </ActionForm>
            ) : (
              <p className="text-sm text-ink-muted">Your team is full.</p>
            )}

            {team.pending.length > 0 && (
              <ul className="divide-y divide-surface-border">
                {team.pending.map((request) => (
                  <li key={request.id} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="break-words font-semibold text-ross-navy">
                        {request.email ?? (request.name || "Name not added yet")}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {request.direction === "join_request"
                          ? `Asked to join · ${formatProgram(request.program)}`
                          : "Invitation pending"}{" "}
                        · expires {formatEasternTime(request.expiresAt)}
                      </p>
                    </div>
                    {request.direction === "join_request" ? (
                      <ActionForm
                        action={respondToInvitation}
                        fields={{ invitationId: request.id }}
                        className="flex gap-2"
                      >
                        <button name="response" value="accept" className={buttonClass}>
                          Accept
                        </button>
                        <button name="response" value="decline" className={secondaryButtonClass}>
                          Decline
                        </button>
                      </ActionForm>
                    ) : (
                      <ActionForm action={cancelInvitation} fields={{ invitationId: request.id }}>
                        <button className={secondaryButtonClass}>Revoke</button>
                      </ActionForm>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Team finder listing">
            <ActionForm action={updateTeamListing} fields={fields} className="space-y-3">
              <label className={labelClass}>
                Team name
                <input
                  name="name"
                  required
                  maxLength={80}
                  defaultValue={team.name}
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Roles sought
                <input
                  name="rolesSought"
                  maxLength={200}
                  defaultValue={team.rolesSought ?? ""}
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Short description
                <textarea
                  name="description"
                  maxLength={500}
                  rows={3}
                  defaultValue={team.description ?? ""}
                  className={inputClass}
                />
              </label>
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" name="discoverable" defaultChecked={team.isDiscoverable} />
                List this team so students can ask to join
              </label>
              <button className={buttonClass}>Save listing</button>
            </ActionForm>
          </Card>
        </>
      )}

      {!registration.closed && (forming || team.status === "pending_review") && (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold text-ink-muted">
            Leave or withdraw
          </summary>
          <div className="mt-3 flex flex-wrap items-start gap-3">
            {forming && (
              <ActionForm action={leaveTeam} fields={fields}>
                <button className={secondaryButtonClass}>Leave team</button>
              </ActionForm>
            )}
            {team.isCaptain && (
              <ActionForm action={withdrawTeam} fields={fields}>
                <button className={secondaryButtonClass}>Withdraw the whole team</button>
              </ActionForm>
            )}
          </div>
          {team.isCaptain && forming && team.members.length > 1 && (
            <p className="mt-2 text-xs text-ink-muted">
              Transfer captaincy to a teammate before leaving.
            </p>
          )}
        </details>
      )}
    </>
  );
}
