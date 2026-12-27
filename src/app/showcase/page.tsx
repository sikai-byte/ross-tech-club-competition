import { notFound } from "next/navigation";
import { ParticipantPage } from "@/components/participant-page";
import { roundCard, roundLink } from "@/components/round1/ui";
import { emptyPublicCloseout } from "@/lib/closeout/model";
import { closeoutEnabled, loadPublicCloseout } from "@/lib/closeout/server";
import { APPROVED_EVENT_DEFAULTS } from "@/lib/config/event-defaults";
import { formatTeamNumber } from "@/lib/domain/eligibility";

export const dynamic = "force-dynamic";

export default async function ShowcasePage() {
  if (!closeoutEnabled()) notFound();
  const showcase = await loadPublicCloseout() ?? emptyPublicCloseout;

  return <ParticipantPage user={null} event={APPROVED_EVENT_DEFAULTS} eyebrow="Competition closeout"
    title="Consented showcase" description="Explore the finalist and award-winning products teams approved for public display.">
    <div className="space-y-5">
      {showcase.recap_summary && <section className={roundCard}>
        <h2 className="text-xl font-bold text-ross-navy">Event recap</h2>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink-muted">{showcase.recap_summary}</p>
      </section>}
      <section className={roundCard}>
        <h2 className="text-xl font-bold text-ross-navy">{showcase.showcase_published
          ? "Finalist & winning products" : "Showcase not yet published"}</h2>
        {!showcase.showcase_published ? <p className="mt-2 text-sm text-ink-muted">
          Approved projects will appear here when the organizers publish the showcase.
        </p> : showcase.entries.length === 0 ? <p className="mt-2 text-sm text-ink-muted">No approved entries yet.</p> :
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {showcase.entries.map((entry) => <article key={entry.team_number}
              className="rounded-xl border border-surface-border bg-surface-muted p-5">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                {formatTeamNumber(entry.team_number)} · {entry.team_name}
              </p>
              <h3 className="mt-1 text-lg font-bold text-ross-navy">{entry.product_title}</h3>
              {entry.award_label && <p className="mt-1 inline-block rounded-full bg-ross-maize-tint px-2 py-1 text-xs font-bold text-ross-navy">
                {entry.award_label}
              </p>}
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink-muted">{entry.approved_summary}</p>
              {(entry.walkthrough_url || entry.demo_url || entry.public_repo_url) && (
                <div className="mt-3 flex flex-wrap gap-3 border-t border-surface-border pt-3 text-sm">
                  {([
                    ["Watch walkthrough", entry.walkthrough_url], ["Open demo", entry.demo_url],
                    ["View public repository", entry.public_repo_url],
                  ] as const).map(([label, url]) => url &&
                    <a key={label} href={url} className={roundLink} target="_blank" rel="noopener noreferrer">{label}</a>)}
                </div>
              )}
            </article>)}
          </div>}
      </section>
      {showcase.survey_url && <section className={`${roundCard} border-l-4 border-l-ross-maize`}>
        <h2 className="text-xl font-bold text-ross-navy">Participant feedback</h2>
        <p className="my-2 text-sm text-ink-muted">Help the club improve next year’s competition.</p>
        <a className={roundLink} href={showcase.survey_url} target="_blank" rel="noopener noreferrer">Take the participant survey</a>
      </section>}
    </div>
  </ParticipantPage>;
}
