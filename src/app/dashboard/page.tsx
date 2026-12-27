import Link from "next/link";
import { redirect } from "next/navigation";
import { ParticipantPage } from "@/components/participant-page";
import { ParticipantNav } from "@/components/teams/ui";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { closeoutEnabled, loadPublicCloseout } from "@/lib/closeout/server";
import { APPROVED_EVENT_DEFAULTS } from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { getPublicEventContent } from "@/lib/content/public-content";
import { getBindingAgreementStatus, loadAgreements } from "@/lib/data/agreements";
import { formatEasternTime, loadDashboardData } from "@/lib/data/dashboard";
import { loadOwnProfile } from "@/lib/data/profile";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import { computeDashboardNextAction, getProgramCategoryLabel } from "@/lib/domain/profile";
import { finalsEnabled } from "@/lib/finals/server";
import { round1Access, round1Enabled } from "@/lib/round1/server";
import type { ParticipantRound1 } from "@/lib/round1/model";

export const dynamic = "force-dynamic";

const card = "rounded-xl border border-surface-border bg-white p-5 shadow-card sm:p-6";
const title = "mb-3 text-lg font-bold text-ross-navy";
const link = "font-semibold text-ross-navy underline underline-offset-4";

export default async function DashboardPage() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) redirect("/auth/sign-in");
  if (round1Enabled() && ctx.roles.includes("judge") && !ctx.roles.includes("organizer")) redirect("/judge/round1");
  if (finalsEnabled() && ctx.roles.includes("judge") && !ctx.roles.includes("organizer")) redirect("/judge/finals");

  const [profile, data, agreements, event] = await Promise.all([
    loadOwnProfile(ctx), loadDashboardData(ctx), loadAgreements(ctx),
    getPublicEventContent().then((content) => content?.event ?? null).catch(() => APPROVED_EVENT_DEFAULTS),
  ]);
  const participant = ctx.roles.includes("participant");
  const showCloseout = participant && closeoutEnabled();
  const closeout = showCloseout ? await loadPublicCloseout() : null;
  let outcome: ParticipantRound1["outcome"] = null;
  if (round1Enabled() && participant) {
    const access = await round1Access("participant");
    if (access.ok) {
      const { data } = await access.db.rpc("round1_read", { ...access.scope, p_view: "participant" });
      outcome = (data as ParticipantRound1 | null)?.outcome ?? null;
    }
  }
  const agreementStatus = getBindingAgreementStatus(agreements);
  const { team, registrationOpen, teamDiscoveryEnabled, milestones, announcements } = data;
  const { nextAction, teamStatusLabel, eligibilityLabel } = computeDashboardNextAction({
    profile: profile ?? { programCategory: null, onboardingCompletedAt: null },
    participant, team, registrationOpen, teamDiscoveryEnabled, ...agreementStatus,
  });

  return (
    <ParticipantPage user={ctx} event={event} eyebrow="Participant workspace" title="Your dashboard"
      description={profile?.fullName ? `Welcome, ${profile.fullName}. Track your competition progress and see what comes next.`
        : "Track your competition progress and see what comes next."}>
      {ctx.roles.includes("organizer") && (
        <p className="mb-5">
          <Link href="/organizer" className={`text-sm ${link}`}>Open the organizer dashboard</Link>
        </p>
      )}
      {round1Enabled() && ctx.roles.includes("judge") && <p className="mb-5">
        <Link href="/judge/round1" className={link}>Open assigned blind reviews</Link>
      </p>}
      {finalsEnabled() && ctx.roles.includes("judge") && <p className="mb-5">
        <Link href="/judge/finals" className={link}>Open finals judge scorecards</Link>
      </p>}
      {showCloseout && <section className={`mb-5 ${card}`}>
        <h2 className={title}>Competition closeout</h2>
        <div className="flex flex-wrap gap-4 text-sm">
          <Link href="/showcase" className={link}>View consented showcase</Link>
          {closeout?.survey_url && <a href={closeout.survey_url} className={link}
            target="_blank" rel="noopener noreferrer">Take the participant survey</a>}
        </div>
      </section>}
      <section className="mb-5 rounded-xl border-l-4 border-ross-maize bg-ross-navy p-5 text-white sm:p-6">
        <h2 className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-ross-maize">Next action</h2>
        <p className="text-lg font-semibold">{nextAction}</p>
        {participant && profile && !profile.onboardingCompletedAt && (
          <Link href="/onboarding" className="mt-2 inline-block text-sm font-semibold text-ross-maize underline">Complete your profile</Link>
        )}
        {!profile && <p className="mt-2 text-sm">Sign out and sign in again to finish setting up your account.</p>}
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        <section className={card}>
          <h2 className={title}>Team status</h2>
          <p className="mb-3 inline-block rounded-full bg-ross-maize-tint px-3 py-1.5 text-sm font-semibold text-ross-navy">{teamStatusLabel}</p>
          {team && <p className="text-sm font-semibold text-ross-navy">
            {team.name}{team.teamNumber !== null && ` · ${formatTeamNumber(team.teamNumber)}`}
          </p>}
          {participant && (
            <div className="mt-3">
              <ParticipantNav myTeam={getFeatureFlags().registrationEnabled} directory={teamDiscoveryEnabled} />
            </div>
          )}
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            Your team registers for the competition here. A MaizePages RSVP is separate and does not register your team.
          </p>
          {getFeatureFlags().participantResourcesEnabled && participant && (
            <Link href="/resources" className={`mt-3 inline-block text-sm ${link}`}>Open kickoff resources and team workspace</Link>
          )}
          {round1Enabled() && participant && (
            <p className="mt-3 text-sm"><Link href="/submissions" className={link}>Round 1 submissions</Link>
              {outcome && <span className="mt-2 block">{outcome === "finalist"
                ? "Your team advanced to the finals." : "Your team was not selected for the finals."}</span>}</p>
          )}
          {finalsEnabled() && participant && (
            <p className="mt-3 text-sm">
              <Link href="/finals/submissions" className={link}>Finals submissions &amp; demo</Link>
            </p>
          )}
        </section>

        <section className={card}>
          <h2 className={title}>Profile &amp; eligibility</h2>
          <dl className="space-y-2 text-sm text-ink-muted">
            <div className="flex flex-wrap gap-x-2"><dt className="font-semibold text-ross-navy">Program:</dt>
              <dd>{getProgramCategoryLabel(profile?.programCategory ?? null)}</dd></div>
            <div className="flex flex-wrap gap-x-2"><dt className="font-semibold text-ross-navy">Eligibility:</dt>
              <dd>{eligibilityLabel}</dd></div>
            <div className="flex flex-wrap gap-x-2"><dt className="font-semibold text-ross-navy">Agreement:</dt>
              <dd>{agreementStatus.label}</dd></div>
          </dl>
          <div className="mt-4 flex flex-wrap gap-4 text-sm">
            {participant && profile && <Link href="/profile" className={link}>Edit profile</Link>}
            <Link href="/agreements" className={link}>Rules &amp; privacy</Link>
          </div>
        </section>

        <section className={card}>
          <h2 className={title}>Approved deadlines &amp; milestones</h2>
          {milestones.length ? <ul className="divide-y divide-surface-border text-sm">
            {milestones.map((milestone) => <li key={milestone.id} className="py-2.5 first:pt-0 last:pb-0">
              <p className="font-semibold text-ross-navy">{milestone.title}</p>
              <p className="mt-1 text-ink-muted">{milestone.startsAt ? formatEasternTime(milestone.startsAt) : milestone.displayLabel}
                {milestone.startsAt && milestone.endsAt && ` – ${formatEasternTime(milestone.endsAt)}`}</p>
              {milestone.location && <p className="mt-1 text-ink-muted">{milestone.location}</p>}
            </li>)}
          </ul> : <p className="text-sm text-ink-muted">No approved deadlines or milestones have been published yet.</p>}
        </section>

        <section className={card}>
          <h2 className={title}>Announcements</h2>
          {announcements.length ? <ul className="divide-y divide-surface-border text-sm">
            {announcements.map((announcement) => <li key={announcement.id} className="py-2.5 first:pt-0 last:pb-0">
              <p className="font-semibold text-ross-navy">{announcement.title}</p>
              <p className="mt-1 whitespace-pre-line break-words text-ink-muted">{announcement.body}</p>
            </li>)}
          </ul> : <p className="text-sm text-ink-muted">No announcements yet. Check here for updates from the organizers.</p>}
        </section>
      </div>
    </ParticipantPage>
  );
}
