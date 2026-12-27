import Link from "next/link";
import { FinalsForm } from "@/components/finals/form";
import { ParticipantPage } from "@/components/participant-page";
import { roundButton, roundCard, roundField, roundLink } from "@/components/round1/ui";
import { APPROVED_EVENT_DEFAULTS } from "@/lib/config/event-defaults";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import { formatCashAmount, type ParticipantFinals } from "@/lib/finals/model";
import { finalsPage } from "@/lib/finals/server";
import { formatEasternTime } from "@/lib/teams/status";

export const dynamic = "force-dynamic";

export default async function FinalsSubmissionsPage() {
  const { ctx, db, scope } = await finalsPage("participant");
  const { data, error } = await db.rpc("finals_read", { ...scope, p_view: "participant" });
  const team = data as ParticipantFinals | null;

  return (
    <ParticipantPage
      user={ctx}
      event={APPROVED_EVENT_DEFAULTS}
      eyebrow="Participant workspace · Finals"
      title="Finalist submission & demo"
      description="Submit your private GitHub repository and two-minute walkthrough links before the finals deadline. Organizers verify access scopes before sharing with judges."
    >
      {error ? (
        <p role="alert">Finals submissions are unavailable. Try again later.</p>
      ) : !team ? (
        <section className={roundCard}>
          Finals submissions are available to registered finalist teams.{" "}
          <Link href="/team" className={roundLink}>
            View your team
          </Link>
          .
        </section>
      ) : !team.isFinalist ? (
        <section className={roundCard}>
          <p className="text-xs font-bold uppercase tracking-widest text-ink-muted">
            {formatTeamNumber(team.number)} · {team.name}
          </p>
          <h2 className="mt-2 text-xl font-bold text-ross-navy">Finals workspace</h2>
          <p className="mt-2 text-sm text-ink-muted">
            Your team is not currently on the approved finalist list.
          </p>
          {(team.resultsPublished || team.galleryPublished) && (
            <p className="mt-3 text-sm">
              <Link href="/finals/gallery" className={roundLink}>
                View published finals results &amp; gallery
              </Link>
            </p>
          )}
        </section>
      ) : (
        <div className="space-y-6">
          {team.resultsPublished && (
            <section className="rounded-xl border-l-4 border-ross-maize bg-ross-navy p-5 text-white shadow-card sm:p-6">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-ross-maize">
                Finals results published
              </p>
              {team.awards.length > 0 ? (
                <ul className="mt-3 space-y-2 text-sm">
                  {team.awards.map((award) => {
                    const cash = formatCashAmount(award.cash_amount_cents);
                    return (
                      <li key={award.id} className="font-semibold">
                        {award.category === "special" ? "Special award · " : ""}
                        {award.label}
                        {cash ? ` — ${cash}` : ""}
                        {award.category === "special" && !award.sponsor_confirmed
                          ? " (pending sponsor confirmation)"
                          : ""}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-white/90">
                  Final results have been published. Thank you for presenting at the 2027 Finals.
                </p>
              )}
              <p className="mt-3 text-sm">
                <Link href="/finals/gallery" className="font-semibold text-ross-maize underline underline-offset-4">
                  Open public results &amp; finalist gallery
                </Link>
              </p>
            </section>
          )}

          <div className="grid gap-5 md:grid-cols-2">
            <section className={roundCard}>
              <p className="text-xs font-bold uppercase tracking-widest text-ink-muted">
                {formatTeamNumber(team.number)} · {team.name}
              </p>
              <h2 className="my-2 text-xl font-bold text-ross-navy">Submission status</h2>
              <p className="text-sm text-ink-muted">
                {team.deadline ? (
                  <>
                    Due <time dateTime={team.deadline}>{formatEasternTime(team.deadline)}</time>
                  </>
                ) : (
                  "The finals submission deadline has not been configured."
                )}
              </p>

              {team.schedule && (
                <div className="mt-4 rounded-lg border border-ross-maize/60 bg-ross-maize-tint/40 p-4 text-sm">
                  <p className="font-bold text-ross-navy">
                    Live demo slot #{team.schedule.slot_order}
                    {team.schedule.room ? ` · ${team.schedule.room}` : ""}
                  </p>
                  <p className="mt-1 text-ross-navy">
                    <time dateTime={team.schedule.starts_at}>{formatEasternTime(team.schedule.starts_at)}</time> –{" "}
                    <time dateTime={team.schedule.ends_at}>{formatEasternTime(team.schedule.ends_at)}</time>
                  </p>
                  {team.schedule.notes && <p className="mt-1 text-ink-muted">{team.schedule.notes}</p>}
                </div>
              )}

              {team.current ? (
                <div className="mt-4 space-y-2 rounded-lg bg-surface-muted p-4 text-sm">
                  <p className="font-semibold text-ross-navy">
                    Version {team.current.version} · {team.current.late ? "Accepted late" : "Received"}
                    {team.current.access_checked_at ? " · Access verified" : " · Pending organizer access check"}
                  </p>
                  <p>
                    <time dateTime={team.current.created_at}>{formatEasternTime(team.current.created_at)}</time>
                  </p>
                  <p>
                    Receipt: <code className="break-all text-xs">{team.current.id}</code>
                  </p>
                  <dl className="space-y-1 pt-1">
                    <div>
                      <dt className="font-semibold text-ross-navy">GitHub repository</dt>
                      <dd className="break-all">
                        <a
                          href={team.current.repo_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={roundLink}
                        >
                          {team.current.repo_url}
                        </a>
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-ross-navy">Two-minute walkthrough</dt>
                      <dd className="break-all">
                        <a
                          href={team.current.walkthrough_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={roundLink}
                        >
                          {team.current.walkthrough_url}
                        </a>
                      </dd>
                    </div>
                    {team.current.live_demo_url && (
                      <div>
                        <dt className="font-semibold text-ross-navy">Live demo link</dt>
                        <dd className="break-all">
                          <a
                            href={team.current.live_demo_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={roundLink}
                          >
                            {team.current.live_demo_url}
                          </a>
                        </dd>
                      </div>
                    )}
                    {team.current.demo_instructions && (
                      <div>
                        <dt className="font-semibold text-ross-navy">Demo instructions</dt>
                        <dd className="whitespace-pre-wrap text-ink-muted">{team.current.demo_instructions}</dd>
                      </div>
                    )}
                  </dl>
                </div>
              ) : (
                <p className="mt-4 text-sm font-semibold text-ross-navy">No finals links submitted yet.</p>
              )}

              {team.history.length > 0 && (
                <div className="mt-4">
                  <h3 className="font-semibold text-ross-navy">Earlier versions</h3>
                  <ul className="mt-2 space-y-2 text-sm">
                    {team.history.map((item) => (
                      <li key={item.id} className="rounded-lg bg-surface-muted p-3">
                        <p className="font-semibold text-ross-navy">
                          Version {item.version} · {item.late ? "Accepted late" : "On time"}
                        </p>
                        <p>
                          <time dateTime={item.created_at}>{formatEasternTime(item.created_at)}</time>
                        </p>
                        <p>
                          Receipt: <code className="break-all text-xs">{item.id}</code>
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            <section className={roundCard}>
              <h2 className="text-xl font-bold text-ross-navy">
                {team.current ? "Replace finals links" : "Submit finals links"}
              </h2>
              <p className="my-3 text-sm text-ink-muted">
                Keep your repository private by default in the club-owned GitHub organization. Organizers review
                access scopes and secrets before sharing with judges.
              </p>
              {team.canSubmit ? (
                <FinalsForm role="participant" action="submit_links">
                  <label className="block text-sm font-semibold text-ross-navy">
                    GitHub repository URL (HTTPS)
                    <input
                      className={roundField}
                      name="repo_url"
                      type="url"
                      required
                      placeholder="https://github.com/ross-tech-club-2027/team-014"
                      defaultValue={team.current?.repo_url ?? ""}
                    />
                  </label>
                  <label className="block text-sm font-semibold text-ross-navy">
                    Two-minute walkthrough URL (HTTPS)
                    <input
                      className={roundField}
                      name="walkthrough_url"
                      type="url"
                      required
                      placeholder="https://www.loom.com/share/..."
                      defaultValue={team.current?.walkthrough_url ?? ""}
                    />
                  </label>
                  <label className="block text-sm font-semibold text-ross-navy">
                    Live demo URL {team.liveDemoRequested ? "(required by organizers)" : "(optional)"}
                    <input
                      className={roundField}
                      name="live_demo_url"
                      type="url"
                      required={team.liveDemoRequested}
                      placeholder="https://demo.example.com"
                      defaultValue={team.current?.live_demo_url ?? ""}
                    />
                  </label>
                  <label className="block text-sm font-semibold text-ross-navy">
                    Live demo instructions / test notes (optional)
                    <textarea
                      className={roundField}
                      name="demo_instructions"
                      rows={3}
                      maxLength={4000}
                      placeholder="Share test walkthrough steps or setup notes without embedding real secrets."
                      defaultValue={team.current?.demo_instructions ?? ""}
                    />
                  </label>
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" name="private_repo_confirmed" value="yes" required className="mt-1" />
                    I confirm our GitHub repository is private by default and free of real sponsor data or secrets.
                  </label>
                  <button className={roundButton}>
                    {team.current ? "Save replacement version" : "Submit finals links"}
                  </button>
                </FinalsForm>
              ) : (
                <p className="text-sm text-ink-muted">
                  Only the team captain can submit before the deadline and before judging opens. Contact the
                  organizers if you need an exception.
                </p>
              )}
            </section>
          </div>

          <section className={roundCard}>
            <h2 className="text-xl font-bold text-ross-navy">Public finalist gallery consent (optional)</h2>
            <p className="my-2 text-sm text-ink-muted">
              Nothing from your team is shown publicly without both your team&apos;s explicit consent and deliberate
              organizer approval. Private repositories and judge scores are never published here.
            </p>
            <p className="mb-4 text-sm font-semibold text-ross-navy">
              Status:{" "}
              {!team.gallery?.team_consented_at
                ? "Not opted in"
                : team.gallery.organizer_approved_at
                  ? `Team consented & organizer approved (${formatEasternTime(team.gallery.organizer_approved_at)})`
                  : `Team consented (${formatEasternTime(team.gallery.team_consented_at)}) · awaiting organizer approval`}
            </p>
            {team.canManageConsent ? (
              <FinalsForm role="participant" action="update_consent" className="max-w-2xl">
                <label className="flex items-start gap-2 text-sm font-semibold text-ross-navy">
                  <input
                    type="checkbox"
                    name="consent"
                    value="yes"
                    defaultChecked={Boolean(team.gallery?.team_consented_at)}
                    className="mt-1"
                  />
                  Our team consents to appear in the public finalist gallery if approved by organizers.
                </label>
                <label className="block text-sm font-semibold text-ross-navy">
                  Public product title
                  <input
                    className={roundField}
                    name="public_title"
                    maxLength={160}
                    placeholder="e.g. Meridian Signal Copilot"
                    defaultValue={team.gallery?.public_title ?? ""}
                  />
                </label>
                <label className="block text-sm font-semibold text-ross-navy">
                  Public project summary
                  <textarea
                    className={roundField}
                    name="public_summary"
                    rows={3}
                    maxLength={2000}
                    placeholder="Short public description of what your team built."
                    defaultValue={team.gallery?.public_summary ?? ""}
                  />
                </label>
                <div className="flex flex-wrap gap-4 text-sm">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      name="share_walkthrough"
                      value="yes"
                      defaultChecked={team.gallery?.share_walkthrough ?? false}
                    />
                    Include two-minute walkthrough link
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      name="share_live_demo"
                      value="yes"
                      defaultChecked={team.gallery?.share_live_demo ?? false}
                    />
                    Include live demo link
                  </label>
                </div>
                <button className={roundButton}>Save gallery consent</button>
              </FinalsForm>
            ) : (
              <p className="text-sm text-ink-muted">Only the team captain can update public gallery consent.</p>
            )}
          </section>
        </div>
      )}
    </ParticipantPage>
  );
}
