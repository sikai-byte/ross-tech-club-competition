import Link from "next/link";
import { notFound } from "next/navigation";
import { ParticipantPage } from "@/components/participant-page";
import { AccessDevin } from "@/components/teams/access-devin";
import { ProjectGithubBranch } from "@/components/teams/project-github-branch";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { formatEasternTime } from "@/lib/data/dashboard";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import { loadParticipantTeamBranch } from "@/lib/github/server";
import { MATERIAL_KINDS, participantProgram } from "@/lib/kickoff/model";
import { kickoffEnabled, loadKickoff } from "@/lib/kickoff/server";

export const dynamic = "force-dynamic";

const card = "rounded-xl border border-surface-border bg-white p-5 shadow-card sm:p-6";
const heading = "mb-3 text-lg font-bold text-ross-navy";
const resourceLink = "font-semibold text-ross-navy underline underline-offset-4";

export default async function ResourcesPage() {
  if (!kickoffEnabled()) notFound();
  const ctx = await getAuthenticatedContext();
  const [data, branch] = await Promise.all([loadKickoff(ctx).catch(() => null), loadParticipantTeamBranch(ctx).catch(() => null)]);
  const team = data?.team;
  const milestone = data?.next_milestone;
  const onboarding = data?.onboarding;
  const updates = data?.materials.filter((material) => material.update_note)
    .sort((a, b) => Date.parse(b.release_at!) - Date.parse(a.release_at!)) ?? [];

  return (
    <ParticipantPage user={ctx} eyebrow="Competition kickoff" title="Resources &amp; onboarding"
      description="Download approved competition materials and check what’s next for your team.">
      {branch && <ProjectGithubBranch branch={branch} />}
      {!data ? <p role="alert" className={card}>Resources are unavailable right now. Please try again later.</p> : (
        <div className="space-y-5">
          {team ? (
            <div className="grid gap-5 md:grid-cols-2">
              <section className={card}>
                <h2 className={heading}>{formatTeamNumber(team.team_number)} · {team.name}</h2>
                <p className="mb-4 inline-block rounded-full bg-ross-maize-tint px-3 py-1 text-sm font-semibold text-ross-navy">
                  {team.status === "locked" ? "Roster locked" : "Registered"}
                </p>
                <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-ink-muted">Accepted roster</h3>
                <ul className="divide-y divide-surface-border text-sm">
                  {team.members.map((member) => <li key={member.id} className="flex flex-wrap justify-between gap-x-2 py-2">
                    <span className="font-semibold text-ross-navy">{member.name || "Team member"}</span>
                    <span className="text-ink-muted">{participantProgram(member)}</span>
                  </li>)}
                </ul>
              </section>
              <section className={card}>
                <h2 className={heading}>Next milestone</h2>
                {milestone ? <div className="space-y-1 text-sm text-ink-muted">
                  <p className="font-semibold text-ross-navy">{milestone.title}</p>
                  {milestone.starts_at && <p>{formatEasternTime(milestone.starts_at)}</p>}
                  {milestone.location && <p>{milestone.location}</p>}
                </div> : <p className="text-sm text-ink-muted">No upcoming dated milestone has been approved.</p>}
              </section>
            </div>
          ) : <p className={`${card} text-sm text-ink-muted`}>
            {ctx ? "Team details are available after your team registration is confirmed."
              : <>You’re viewing public materials. <Link href="/auth/sign-in" className={resourceLink}>Sign in</Link> to see resources shared with you.</>}
          </p>}

          <section className={card}>
            <h2 className={heading}>Released materials</h2>
            {data.materials.length ? <ul className="divide-y divide-surface-border">
              {data.materials.map((material) => <li key={material.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold text-ross-navy">{material.title}</p>
                  <p className="mt-1 text-xs text-ink-muted">
                    {MATERIAL_KINDS[material.kind]} · v{material.version} · Released {formatEasternTime(material.release_at!)}
                  </p>
                </div>
                <a href={`/resources/${material.id}/download`} className={`text-sm ${resourceLink}`}
                  aria-label={`Download ${material.title}, version ${material.version}`}>Download</a>
              </li>)}
            </ul> : <p className="text-sm text-ink-muted">No materials have been released to you yet.</p>}
          </section>

          <div className={onboarding ? "grid gap-5 md:grid-cols-2" : undefined}>
            {onboarding && data.devin_status && <AccessDevin onboarding={onboarding} status={data.devin_status} />}
            <section className={card}>
              <h2 className={heading}>Material updates</h2>
              {updates.length ? <ul className="divide-y divide-surface-border text-sm">
                {updates.map((material) => <li key={material.id} className="py-3 first:pt-0">
                  <h3 className="font-semibold text-ross-navy">{material.title} · v{material.version}</h3>
                  <p className="mt-1 whitespace-pre-line break-words text-ink-muted">{material.update_note}</p>
                  <p className="mt-1 text-xs text-ink-muted">{formatEasternTime(material.release_at!)}</p>
                </li>)}
              </ul> : <p className="text-sm text-ink-muted">No material updates yet.</p>}
            </section>
          </div>
        </div>
      )}
    </ParticipantPage>
  );
}
