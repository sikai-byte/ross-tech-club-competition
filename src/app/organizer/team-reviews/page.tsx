import { redirect } from "next/navigation";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ActionForm } from "@/components/teams/action-form";
import { buttonClass, Card, inputClass, secondaryButtonClass } from "@/components/teams/ui";
import { requireEventRole } from "@/lib/auth/session";
import { APPROVED_EVENT_DEFAULTS, DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { getPublicEventContent } from "@/lib/content/public-content";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { organizerTeamAction } from "@/lib/teams/actions";
import { formatProgram } from "@/lib/teams/status";
import type { OrganizerTeam } from "@/lib/teams/types";

export const dynamic = "force-dynamic";

export default async function TeamReviewsPage() {
  const { ctx, decision } = await requireEventRole("organizer");
  const supabase = await createServerSupabaseClient();
  if (!ctx || !supabase) redirect("/auth/sign-in");

  const teams = decision.allowed
    ? (((await supabase.rpc("organizer_list_teams", { p_event_id: DEFAULT_EVENT_ID })).data ??
        []) as OrganizerTeam[])
    : [];
  let event;
  try {
    event = (await getPublicEventContent())?.event;
  } catch {
    event = APPROVED_EVENT_DEFAULTS;
  }

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader
        features={getFeatureFlags()}
        signedIn={decision.allowed}
        canEditContent={decision.allowed}
      />
      <main id="main-content" className="mx-auto w-full max-w-4xl flex-1 space-y-5 px-4 py-8">
        <h1 className="text-2xl font-bold text-ross-navy">Team registration review</h1>
        {!decision.allowed ? (
          <p role="alert" className="text-sm text-ink-muted">
            {decision.message}
          </p>
        ) : teams.length === 0 ? (
          <p className="text-sm text-ink-muted">No active teams yet.</p>
        ) : (
          teams.map((team) => <TeamReview key={team.id} team={team} />)
        )}
      </main>
      {event && (
        <SiteFooter contactEmails={event.contactEmails} maizepagesUrl={event.maizepagesUrl} />
      )}
    </div>
  );
}

function TeamReview({ team }: { team: OrganizerTeam }) {
  const open = team.status === "forming" || team.status === "pending_review";
  const status = team.waitlisted ? "Waitlisted" : team.status.replace("_", " ");
  const transferDescriptionId = `transfer-team-lead-${team.id}`;

  return (
    <Card title={team.name}>
      <p className="text-sm font-semibold capitalize text-ross-navy">
        {status}
        {team.teamNumber !== null && ` · ${formatTeamNumber(team.teamNumber)}`}
      </p>
      <ul className="text-sm text-ink">
        {team.members.map((member) => (
          <li key={member.userId}>
            {member.name || "Name not added yet"} · {formatProgram(member.program)}
            {member.role === "captain" && " · Team lead"}
          </li>
        ))}
      </ul>
      {team.blockers.length > 0 && (
        <ul className="list-disc pl-5 text-sm text-red-800">
          {team.blockers.map((blocker) => (
            <li key={blocker}>{blocker}</li>
          ))}
        </ul>
      )}
      <ActionForm action={organizerTeamAction} fields={{ teamId: team.id }} className="space-y-3">
        <label className="block text-sm font-semibold text-ross-navy">
          Reason (required for everything except approval; logged)
          <textarea name="reason" rows={2} maxLength={500} className={inputClass} />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          {team.status === "pending_review" && (
            <button name="decision" value="approve" className={buttonClass}>
              Approve
            </button>
          )}
          {open && (
            <button name="decision" value="override" className={secondaryButtonClass}>
              Register by override
            </button>
          )}
          {team.status !== "forming" && (
            <button name="decision" value="return" className={secondaryButtonClass}>
              Return to forming
            </button>
          )}
          {team.status === "registered" && (
            <button name="decision" value="lock" className={secondaryButtonClass}>
              Lock
            </button>
          )}
          <button name="decision" value="withdraw" className={secondaryButtonClass}>
            Withdraw
          </button>
          <label className="ml-auto flex items-center gap-2 text-xs text-ink-muted">
            New team lead
            <select name="userId" className="rounded-md border border-surface-border px-2 py-1.5">
              {team.members.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.name || "Unnamed member"}
                </option>
              ))}
            </select>
          </label>
          <button name="decision" value="captain" aria-describedby={transferDescriptionId} className={secondaryButtonClass}>
            Transfer team lead
          </button>
        </div>
        <p id={transferDescriptionId} className="text-xs text-ink-muted">
          Transferring the role moves roster-management rights to the selected team member.
        </p>
      </ActionForm>
    </Card>
  );
}
