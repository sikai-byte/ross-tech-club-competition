import { notFound } from "next/navigation";
import { ParticipantPage } from "@/components/participant-page";
import { roundCard, roundLink } from "@/components/round1/ui";
import { APPROVED_EVENT_DEFAULTS, DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import { formatCashAmount, type PublicFinalsGallery } from "@/lib/finals/model";
import { finalsEnabled } from "@/lib/finals/server";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/admin";
import { formatEasternTime } from "@/lib/teams/status";

export const dynamic = "force-dynamic";

export default async function FinalsGalleryPage() {
  if (!finalsEnabled()) notFound();
  const db = createServiceRoleSupabaseClient();
  if (!db) {
    return (
      <ParticipantPage
        user={null}
        event={APPROVED_EVENT_DEFAULTS}
        eyebrow="Competition results · Finals"
        title="Finals results & finalist gallery"
        description="Approved competition awards and team-consented public finalist demos. Judge scorecards and private repositories remain confidential."
      >
        <section className={roundCard}>
          <h2 className="text-lg font-semibold text-ross-navy">Results not yet published</h2>
          <p className="mt-2 text-sm text-ink-muted">
            Official awards and consented finalist demos will appear here once organizers publish them after live finals.
          </p>
        </section>
      </ParticipantPage>
    );
  }
  const { data, error } = await db.rpc("finals_read", {
    p_event: DEFAULT_EVENT_ID,
    p_user: null,
    p_aal: "aal1",
    p_view: "gallery",
  });
  if (error || !data) {
    return (
      <ParticipantPage
        user={null}
        event={APPROVED_EVENT_DEFAULTS}
        eyebrow="Competition results · Finals"
        title="Finals results & finalist gallery"
        description="Approved competition awards and team-consented public finalist demos. Judge scorecards and private repositories remain confidential."
      >
        <section className={roundCard}>
          <h2 className="text-lg font-semibold text-ross-navy">Results not yet published</h2>
          <p className="mt-2 text-sm text-ink-muted">
            Official awards and consented finalist demos will appear here once organizers publish them after live finals.
          </p>
        </section>
      </ParticipantPage>
    );
  }

  const published = data as PublicFinalsGallery;
  const mainAwards = published.awards.filter((award) => award.category === "main");
  const specialAwards = published.awards.filter((award) => award.category === "special");

  return (
    <ParticipantPage
      user={null}
      event={APPROVED_EVENT_DEFAULTS}
      eyebrow="Competition results · Finals"
      title="Finals results & finalist gallery"
      description="Approved competition awards and team-consented public finalist demos. Judge scorecards and private repositories remain confidential."
    >
      <div className="space-y-6">
        {published.results_published_at && (
          <section className={roundCard}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-2xl font-bold text-ross-navy">Official awards</h2>
              <p className="text-xs text-ink-muted">
                Published <time dateTime={published.results_published_at}>{formatEasternTime(published.results_published_at)}</time>
              </p>
            </div>

            {mainAwards.length > 0 && (
              <div className="mt-4">
                <h3 className="text-xs font-bold uppercase tracking-widest text-ink-muted">Main ranking</h3>
                <ul className="mt-2 grid gap-3 sm:grid-cols-3">
                  {mainAwards.map((award) => {
                    const cash = formatCashAmount(award.cash_amount_cents);
                    return (
                      <li
                        key={award.id}
                        className="rounded-xl border border-ross-maize/60 bg-ross-maize-tint/30 p-4"
                      >
                        <p className="text-xs font-bold uppercase tracking-wider text-ross-navy">
                          {award.label}
                        </p>
                        <p className="mt-1 text-lg font-bold text-ross-navy">
                          {formatTeamNumber(award.team_number)}
                        </p>
                        <p className="text-sm font-medium text-ink-muted">{award.team_name}</p>
                        {cash && <p className="mt-2 text-sm font-bold text-ross-navy">{cash}</p>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {specialAwards.length > 0 && (
              <div className="mt-6">
                <h3 className="text-xs font-bold uppercase tracking-widest text-ink-muted">Special awards</h3>
                <ul className="mt-2 grid gap-3 sm:grid-cols-2">
                  {specialAwards.map((award) => {
                    const cash = formatCashAmount(award.cash_amount_cents);
                    return (
                      <li key={award.id} className="rounded-xl border border-surface-border bg-surface-muted p-4">
                        <p className="text-xs font-bold uppercase tracking-wider text-ross-navy">
                          {award.label}
                        </p>
                        <p className="mt-1 text-lg font-bold text-ross-navy">
                          {formatTeamNumber(award.team_number)} · {award.team_name}
                        </p>
                        <p className="mt-1 text-xs text-ink-muted">
                          {cash ? `${cash} · ` : ""}
                          {award.sponsor_confirmed ? "Sponsor confirmed" : "Pending sponsor confirmation"}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {mainAwards.length === 0 && specialAwards.length === 0 && (
              <p className="mt-3 text-sm text-ink-muted">No awards have been listed yet.</p>
            )}
          </section>
        )}

        {published.gallery_published_at && (
          <section className={roundCard}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-2xl font-bold text-ross-navy">Public finalist gallery</h2>
              <p className="text-xs text-ink-muted">
                Team-consented &amp; organizer-approved
              </p>
            </div>
            {published.entries.length > 0 ? (
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {published.entries.map((entry) => (
                  <article
                    key={entry.team_number}
                    className="flex flex-col justify-between rounded-xl border border-surface-border bg-surface-muted p-5"
                  >
                    <div>
                      <p className="text-xs font-bold uppercase tracking-widest text-ink-muted">
                        {formatTeamNumber(entry.team_number)} · {entry.team_name}
                      </p>
                      <h3 className="mt-1 text-xl font-bold text-ross-navy">{entry.public_title}</h3>
                      {entry.public_summary && (
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink-muted">
                          {entry.public_summary}
                        </p>
                      )}
                    </div>
                    {(entry.walkthrough_url || entry.live_demo_url) && (
                      <div className="mt-4 flex flex-wrap gap-4 border-t border-surface-border pt-3 text-sm">
                        {entry.walkthrough_url && (
                          <a
                            href={entry.walkthrough_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={roundLink}
                          >
                            Watch 2-min walkthrough
                          </a>
                        )}
                        {entry.live_demo_url && (
                          <a
                            href={entry.live_demo_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={roundLink}
                          >
                            Open live demo
                          </a>
                        )}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-ink-muted">
                No consented finalist entries have been approved for public display yet.
              </p>
            )}
          </section>
        )}
      </div>
    </ParticipantPage>
  );
}
