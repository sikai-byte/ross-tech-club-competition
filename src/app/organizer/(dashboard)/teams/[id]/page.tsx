import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Badge,
  buttonClass,
  cardClass,
  Flash,
  formatEastern,
  inputClass,
  linkClass,
  PageTitle,
  secondaryButtonClass,
} from "@/components/organizer/ui";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import type { TeamStatus } from "@/lib/domain/types";
import { loadOrganizerSnapshot } from "@/lib/organizer/data";
import { requireOrganizer } from "@/lib/organizer/guard";
import { buildTeams, PROGRAM_LABELS, TEAM_STATUS_LABELS } from "@/lib/organizer/roster";
import { revokeInvitation, setTeamStatus } from "../../../actions";

const TEAM_ACTIONS: Record<TeamStatus, [action: string, label: string][]> = {
  forming: [
    ["register", "Approve registration"],
    ["withdraw", "Withdraw team"],
  ],
  pending_review: [
    ["register", "Approve registration"],
    ["return_to_forming", "Return to forming"],
    ["withdraw", "Withdraw team"],
  ],
  registered: [
    ["lock", "Lock roster"],
    ["return_to_forming", "Return to forming"],
    ["withdraw", "Withdraw team"],
  ],
  locked: [["unlock", "Unlock roster"]],
  withdrawn: [["return_to_forming", "Reinstate as forming"]],
};

export default async function TeamPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const { supabase } = await requireOrganizer();
  const [{ id }, flash] = await Promise.all([params, searchParams]);
  const team = buildTeams(await loadOrganizerSnapshot(supabase, DEFAULT_EVENT_ID)).find(
    (t) => t.id === id
  );
  if (!team) notFound();

  return (
    <>
      <Link href="/organizer/teams" className={`${linkClass} mb-3 inline-block text-sm`}>
        Back to teams
      </Link>
      <PageTitle title={team.name}>
        {TEAM_STATUS_LABELS[team.status]} · {formatTeamNumber(team.team_number)}
      </PageTitle>
      <Flash {...flash} />

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={cardClass}>
          <h2 className="text-lg font-bold text-ross-navy">Members ({team.members.length}/4)</h2>
          <ul className="mt-2 divide-y divide-surface-border text-sm">
            {team.members.map((member) => (
              <li key={member.id} className="py-2">
                <p className="font-semibold">
                  {member.full_name || "(no name yet)"} {member.isCaptain && <Badge>Captain</Badge>}
                </p>
                <p className="break-all text-xs text-ink-muted">{member.email}</p>
                <p className="text-xs">
                  {PROGRAM_LABELS[member.program_category ?? "undeclared"]} · Agreement{" "}
                  {member.acceptedAgreement ? "accepted" : "not accepted"}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section className={cardClass}>
          <h2 className="text-lg font-bold text-ross-navy">Review</h2>
          {team.blockers.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-red-800">
              {team.blockers.map((blocker) => (
                <li key={blocker}>{blocker}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-ink-muted">
              {team.status === "forming" || team.status === "pending_review"
                ? "Meets all registration rules."
                : "No open eligibility review."}
            </p>
          )}

          <form action={setTeamStatus} className="mt-4 space-y-3">
            <input type="hidden" name="teamId" value={team.id} />
            <label className="block text-xs font-semibold text-ross-navy">
              Reason (required for exceptions, returns, withdrawals and unlocks)
              <textarea name="reason" maxLength={500} rows={3} className={`mt-1 ${inputClass}`} />
            </label>
            {team.blockers.length > 0 && (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="override" className="mt-1" />
                <span>
                  Grant exception. Covers closed or not yet open registration, deadline, capacity,
                  program review and composition only.
                </span>
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              {TEAM_ACTIONS[team.status].map(([action, label], i) => (
                <button
                  key={action}
                  type="submit"
                  name="action"
                  value={action}
                  className={i === 0 ? buttonClass : secondaryButtonClass}
                >
                  {label}
                </button>
              ))}
            </div>
          </form>
        </section>

        <section className={`${cardClass} lg:col-span-2`}>
          <h2 className="text-lg font-bold text-ross-navy">Pending invitations and requests</h2>
          {team.invitations.length === 0 ? (
            <p className="mt-2 text-sm text-ink-muted">None.</p>
          ) : (
            <ul className="mt-2 divide-y divide-surface-border">
              {team.invitations.map((invite) => (
                <li key={invite.id} className="py-3 text-sm">
                  <p className="break-all font-semibold">
                    {invite.invitee_email} {invite.expired && <Badge>Expired</Badge>}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {invite.direction === "team_invite" ? "Team invitation" : "Join request"} ·{" "}
                    {invite.expired ? "Expired" : "Expires"}{" "}
                    {formatEastern(invite.expires_at)} ET
                  </p>
                  <form action={revokeInvitation} className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <input type="hidden" name="teamId" value={team.id} />
                    <input type="hidden" name="invitationId" value={invite.id} />
                    <input
                      name="reason"
                      required
                      maxLength={500}
                      aria-label={`Reason for ${invite.expired ? "clearing" : "revoking"} ${invite.invitee_email}`}
                      placeholder="Reason"
                      className={inputClass}
                    />
                    <button type="submit" className={`${secondaryButtonClass} whitespace-nowrap`}>
                      {invite.expired ? "Clear" : "Revoke"}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
