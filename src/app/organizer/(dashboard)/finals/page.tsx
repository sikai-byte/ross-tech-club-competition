import Link from "next/link";
import { FinalsForm } from "@/components/finals/form";
import {
  DueInput,
  ReasonInput,
  RoundHeading,
  roundButton,
  roundCard,
  roundField,
  roundLink,
} from "@/components/round1/ui";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import {
  FINALS_CRITERIA,
  FINALS_WEIGHTS,
  formatCashAmount,
  rankFinalsTeams,
  type FinalsDeliberation,
  type RankedFinalsTeam,
  type TieBreakStatus,
} from "@/lib/finals/model";
import { finalsPage } from "@/lib/finals/server";
import { formatEasternTime } from "@/lib/teams/status";

const id = (value: string) => <input type="hidden" name="id" value={value} />;

const TIE_LABELS: Record<TieBreakStatus, string | null> = {
  none: null,
  broken_by_prototype: "Tie broken by Working prototype",
  broken_by_business_value: "Tie broken by Business value",
  tied_deliberation: "Exact tie — organizer/judge deliberation required",
};

function FinalistCard({
  item,
  judges,
  closed,
  resultsPublished,
  liveDemoRequested,
}: {
  item: RankedFinalsTeam;
  judges: FinalsDeliberation["judges"];
  closed: boolean;
  resultsPublished: boolean;
  liveDemoRequested: boolean;
}) {
  const { team, stats, rank, tieBreak } = item;
  const latest = team.versions[0];
  const tieLabel = TIE_LABELS[tieBreak];

  return (
    <article className={roundCard}>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-ink-muted">
            {rank !== null ? `Rank #${rank}` : "Unscored"}
            {team.schedule
              ? ` · Demo slot #${team.schedule.slot_order}${team.schedule.room ? ` (${team.schedule.room})` : ""}`
              : ""}
          </p>
          <h3 className="mt-1 text-lg font-bold text-ross-navy">
            {formatTeamNumber(team.number)} · {team.name}
          </h3>
          <p className="mt-1 text-sm text-ink-muted">
            {!latest
              ? "Missing finals submission"
              : `Version ${latest.version} · ${latest.late ? "Late override" : "Received on time"}`}
            {!team.confirmed && " · No longer registered"}
            {team.awards.length > 0 &&
              ` · ${team.awards.map((award) => award.label).join(", ")}`}
          </p>
          {tieLabel && (
            <p className="mt-1 inline-block rounded-full bg-ross-maize-tint px-2.5 py-0.5 text-xs font-semibold text-ross-navy">
              {tieLabel}
            </p>
          )}
        </div>
        <div className="rounded-lg bg-surface-muted px-3 py-2 text-sm text-ross-navy">
          <b>{stats.average === null ? "No completed score" : `${stats.average.toFixed(1)} / 100 avg`}</b>
          <p>
            {stats.complete}/{stats.eligible} eligible complete
            {stats.excluded > 0 ? ` · ${stats.excluded} excluded` : ""}
          </p>
          {stats.prototypeAverage !== null && stats.businessValueAverage !== null && (
            <p className="text-xs text-ink-muted">
              Prototype: {stats.prototypeAverage.toFixed(2)}/5 · Business value:{" "}
              {stats.businessValueAverage.toFixed(2)}/5
            </p>
          )}
        </div>
      </header>

      <div className="space-y-3 border-t border-surface-border py-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold text-ross-navy">
            Demo schedule:{" "}
            <span className="font-normal text-ink-muted">
              {team.schedule
                ? `Slot #${team.schedule.slot_order} · ${formatEasternTime(team.schedule.starts_at)} – ${formatEasternTime(team.schedule.ends_at)}${team.schedule.room ? ` · ${team.schedule.room}` : ""}`
                : "Not scheduled"}
            </span>
          </p>
        </div>
        {team.confirmed && !resultsPublished && (
          <details>
            <summary className="cursor-pointer font-semibold text-ross-navy">Set demo slot</summary>
            <FinalsForm role="organizer" action="schedule" className="mt-2 grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="team" value={team.id} />
              <label className="block font-semibold text-ross-navy">
                Slot order
                <input
                  className={roundField}
                  name="slot_order"
                  type="number"
                  min={1}
                  max={999}
                  required
                  defaultValue={team.schedule?.slot_order ?? 1}
                />
              </label>
              <label className="block font-semibold text-ross-navy">
                Room / venue
                <input
                  className={roundField}
                  name="room"
                  maxLength={200}
                  placeholder="Ross R1210"
                  defaultValue={team.schedule?.room ?? ""}
                />
              </label>
              <label className="block font-semibold text-ross-navy">
                Start time (with time zone)
                <input
                  className={roundField}
                  name="starts_at"
                  required
                  placeholder="2027-02-19T09:00:00-05:00"
                  defaultValue={team.schedule?.starts_at ?? ""}
                />
              </label>
              <label className="block font-semibold text-ross-navy">
                End time (with time zone)
                <input
                  className={roundField}
                  name="ends_at"
                  required
                  placeholder="2027-02-19T09:15:00-05:00"
                  defaultValue={team.schedule?.ends_at ?? ""}
                />
              </label>
              <label className="block font-semibold text-ross-navy sm:col-span-2">
                Schedule notes (optional)
                <input
                  className={roundField}
                  name="notes"
                  maxLength={1000}
                  defaultValue={team.schedule?.notes ?? ""}
                />
              </label>
              <div className="sm:col-span-2">
                <button className={roundButton}>Save demo slot</button>
              </div>
            </FinalsForm>
          </details>
        )}
      </div>

      {latest && (
        <div className="space-y-3 border-t border-surface-border py-3 text-sm">
          <p className="font-semibold text-ross-navy">
            {latest.access_checked_at
              ? `Access & scope verified (${formatEasternTime(latest.access_checked_at)})`
              : "Access & scope check pending"}
          </p>
          {latest.access_notes && <p className="text-ink-muted">Notes: {latest.access_notes}</p>}
          <ul className="space-y-1.5">
            {team.versions.map((version) => (
              <li key={version.id} className="rounded-lg bg-surface-muted p-2.5">
                <p className="font-semibold text-ross-navy">
                  v{version.version}
                  {version === latest ? " (current)" : " (archived)"} · {formatEasternTime(version.created_at)} ·{" "}
                  {version.late ? "Late" : "On time"}
                </p>
                <div className="mt-1 flex flex-wrap gap-3">
                  <a className={roundLink} href={version.repo_url} target="_blank" rel="noopener noreferrer">
                    GitHub repo
                  </a>
                  <a className={roundLink} href={version.walkthrough_url} target="_blank" rel="noopener noreferrer">
                    2-min walkthrough
                  </a>
                  {version.live_demo_url && (
                    <a className={roundLink} href={version.live_demo_url} target="_blank" rel="noopener noreferrer">
                      Live demo
                    </a>
                  )}
                </div>
                {version.demo_instructions && (
                  <p className="mt-1 whitespace-pre-wrap text-xs text-ink-muted">{version.demo_instructions}</p>
                )}
              </li>
            ))}
          </ul>
          {team.confirmed && closed && !resultsPublished && !latest.access_checked_at && (
            <FinalsForm role="organizer" action="check_access">
              <input type="hidden" name="submission" value={latest.id} />
              <p className="text-ink-muted">
                Verify repository privacy, judge access scopes, secret hygiene, and walkthrough playback before
                sharing with judges.
              </p>
              <label className="block font-semibold text-ross-navy">
                Access check notes (optional)
                <input
                  className={roundField}
                  name="access_notes"
                  maxLength={1000}
                  placeholder="Private club org repo verified; walkthrough plays cleanly."
                />
              </label>
              <button className={roundButton}>Confirm access &amp; scope check</button>
            </FinalsForm>
          )}
        </div>
      )}

      {team.confirmed && closed && !resultsPublished && !latest?.frozen_at && (
        <details className="border-t border-surface-border py-3 text-sm">
          <summary className="cursor-pointer font-semibold text-ross-navy">
            Accept late submission with override
          </summary>
          <FinalsForm role="organizer" action="override_links" className="mt-3">
            <input type="hidden" name="team" value={team.id} />
            <label className="block font-semibold text-ross-navy">
              GitHub repository URL (HTTPS)
              <input className={roundField} name="repo_url" type="url" required />
            </label>
            <label className="block font-semibold text-ross-navy">
              Two-minute walkthrough URL (HTTPS)
              <input className={roundField} name="walkthrough_url" type="url" required />
            </label>
            <label className="block font-semibold text-ross-navy">
              Live demo URL {liveDemoRequested ? "(required)" : "(optional)"}
              <input className={roundField} name="live_demo_url" type="url" required={liveDemoRequested} />
            </label>
            <label className="block font-semibold text-ross-navy">
              Demo instructions (optional)
              <textarea className={roundField} name="demo_instructions" rows={2} maxLength={4000} />
            </label>
            <ReasonInput />
            <button className={roundButton}>Record late version</button>
          </FinalsForm>
        </details>
      )}

      <details open={team.reviews.length > 0} className="border-t border-surface-border py-3 text-sm">
        <summary className="cursor-pointer font-semibold text-ross-navy">
          Finals judge assignments &amp; scorecards ({team.reviews.length})
        </summary>
        {team.reviews.length ? (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {team.reviews.map((review) => (
              <li key={review.id} className="space-y-2 break-words rounded-lg bg-surface-muted p-3">
                <p className="font-semibold text-ross-navy">{review.email}</p>
                <p>
                  {review.state === "conflict"
                    ? "Excluded · Conflict"
                    : review.state === "recused"
                      ? "Excluded · Recused"
                      : !review.eligible
                        ? "Excluded · Inactive judge"
                        : review.submitted_at
                          ? `Completed · ${Number(review.total).toFixed(1)} / 100`
                          : `Incomplete · due ${formatEasternTime(review.due_at)}`}
                </p>
                {review.reason && <p className="text-ink-muted">Reason: {review.reason}</p>}
                {review.scores && (
                  <p className="text-xs text-ink-muted">
                    {review.scores
                      .map((score, index) => `${FINALS_CRITERIA[index]}: ${score || "—"}`)
                      .join(" · ")}
                  </p>
                )}
                {review.notes && <p className="whitespace-pre-wrap">{review.notes}</p>}
                {review.eligible && !resultsPublished && (
                  <details>
                    <summary className="cursor-pointer font-semibold text-ross-navy">Manage scorecard</summary>
                    <FinalsForm
                      role="organizer"
                      action={review.submitted_at ? "reopen" : "reschedule"}
                      className="mt-2"
                    >
                      {id(review.id)}
                      <DueInput label="New scorecard deadline" />
                      <ReasonInput />
                      <button className={roundButton}>
                        {review.submitted_at ? "Reopen locked scorecard" : "Change scorecard deadline"}
                      </button>
                    </FinalsForm>
                    <FinalsForm role="organizer" action="exclude" className="mt-2">
                      {id(review.id)}
                      <ReasonInput />
                      <button className={roundButton}>Exclude for conflict</button>
                    </FinalsForm>
                  </details>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-ink-muted">No finals judges assigned.</p>
        )}

        {team.confirmed &&
          closed &&
          !resultsPublished &&
          latest &&
          judges.some((judge) => !team.reviews.some((review) => review.judge_id === judge.id)) && (
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {(latest.access_checked_at ? ["assign", "conflict"] : ["conflict"]).map((action) => (
                <FinalsForm
                  key={action}
                  role="organizer"
                  action={action}
                  className="rounded-lg border border-surface-border p-3"
                >
                  <input type="hidden" name="submission" value={latest.id} />
                  <label className="block font-semibold text-ross-navy">
                    {action === "assign" ? "Assign finals judge" : "Record judge conflict"}
                    <select className={roundField} name="judge" required defaultValue="">
                      <option value="" disabled>
                        Select a judge
                      </option>
                      {judges
                        .filter((judge) => !team.reviews.some((review) => review.judge_id === judge.id))
                        .map((judge) => (
                          <option key={judge.id} value={judge.id}>
                            {judge.email}
                          </option>
                        ))}
                    </select>
                  </label>
                  <DueInput label="Scorecard deadline" />
                  {action === "conflict" && <ReasonInput />}
                  <button className={roundButton}>
                    {action === "assign" ? "Save assignment" : "Save conflict"}
                  </button>
                </FinalsForm>
              ))}
            </div>
          )}
      </details>

      <details className="border-t border-surface-border pt-3 text-sm">
        <summary className="cursor-pointer font-semibold text-ross-navy">
          Public gallery consent &amp; approval (
          {!team.gallery?.team_consented_at
            ? "No team consent"
            : team.gallery.organizer_approved_at
              ? "Approved"
              : "Awaiting organizer approval"}
          )
        </summary>
        {team.gallery?.team_consented_at ? (
          <div className="mt-3 space-y-2 rounded-lg bg-surface-muted p-3">
            <p className="font-semibold text-ross-navy">{team.gallery.public_title}</p>
            {team.gallery.public_summary && (
              <p className="whitespace-pre-wrap text-ink-muted">{team.gallery.public_summary}</p>
            )}
            <p className="text-xs text-ink-muted">
              Consented links:{" "}
              {[
                team.gallery.share_walkthrough && "2-min walkthrough",
                team.gallery.share_live_demo && "Live demo",
              ]
                .filter(Boolean)
                .join(", ") || "Summary only (no external links)"}
            </p>
            <FinalsForm
              role="organizer"
              action={team.gallery.organizer_approved_at ? "revoke_gallery" : "approve_gallery"}
              className="mt-2"
            >
              <input type="hidden" name="team" value={team.id} />
              <ReasonInput />
              <button className={roundButton}>
                {team.gallery.organizer_approved_at ? "Revoke public approval" : "Approve for public gallery"}
              </button>
            </FinalsForm>
          </div>
        ) : (
          <p className="mt-2 text-ink-muted">
            This team has not submitted public showcase consent. Public materials require explicit team consent
            first.
          </p>
        )}
      </details>
    </article>
  );
}

export default async function OrganizerFinalsPage() {
  const { db, scope } = await finalsPage("organizer");
  const { data, error } = await db.rpc("finals_read", { ...scope, p_view: "organizer" });
  const state = data as FinalsDeliberation | null;
  const settings = state?.settings;
  const started = Boolean(settings?.opened_at);
  const resultsPublished = Boolean(settings?.results_published_at);
  const galleryPublished = Boolean(settings?.gallery_published_at);
  const closed = Boolean(settings && Date.parse(settings.submission_due_at) <= Date.now());
  const rubric = state?.rubrics[0];
  const ranked = state ? rankFinalsTeams(state.teams) : [];
  const mainAwards = state?.awards.filter((award) => award.category === "main") ?? [];
  const specialAwards = state?.awards.filter((award) => award.category === "special") ?? [];
  const finalistTeams = state?.teams.filter((team) => team.confirmed && team.isFinalist) ?? [];

  return (
    <>
      <RoundHeading eyebrow="Organizer workspace · Finals" title="Finals deliberation & awards">
        Configure finalist link deadlines, verify repository access scopes, manage live demo schedules and
        independent scorecards, resolve ties, and control manual results and gallery publication.
      </RoundHeading>

      {error || !state ? (
        <p role="alert">Finals data is unavailable. Try again later.</p>
      ) : (
        <>
          <div className="mb-6 grid gap-4 md:grid-cols-3">
            <section className={roundCard}>
              <h2 className="text-lg font-bold text-ross-navy">Submission settings</h2>
              <p className="my-2 text-sm text-ink-muted">
                {settings ? formatEasternTime(settings.submission_due_at) : "Not configured"}
              </p>
              <p className="mb-2 text-xs text-ink-muted">
                Live demo link: {settings?.live_demo_requested ? "Required" : "Optional"}
              </p>
              {!started && (
                <FinalsForm role="organizer" action="configure">
                  <DueInput label="Finals submission deadline" />
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="live_demo_requested"
                      value="yes"
                      defaultChecked={settings?.live_demo_requested ?? false}
                    />
                    Require live demo URL
                  </label>
                  <button className={roundButton}>Save settings</button>
                </FinalsForm>
              )}
              <p className="mt-2 text-sm text-ink-muted">
                {finalistTeams.filter((team) => team.versions.length > 0).length}/{finalistTeams.length} finalists
                submitted
              </p>
            </section>

            <section className={roundCard}>
              <h2 className="text-lg font-bold text-ross-navy">Finals rubric</h2>
              <p className="my-2 text-sm text-ink-muted">
                {rubric
                  ? `Version ${rubric.version} · ${started ? "Locked" : "Draft"}`
                  : "Draft weights · not yet saved"}
              </p>
              {settings && !started ? (
                <details open={!rubric}>
                  <summary className="mb-2 cursor-pointer text-sm font-semibold text-ross-navy">
                    Save finals rubric version
                  </summary>
                  <FinalsForm role="organizer" action="rubric">
                    {FINALS_CRITERIA.map((criterion, index) => (
                      <label key={criterion} className="block text-sm">
                        {criterion} (%)
                        <input
                          className={roundField}
                          name="weight"
                          type="number"
                          min={1}
                          max={100}
                          required
                          defaultValue={rubric?.weights[index] ?? FINALS_WEIGHTS[index]}
                        />
                      </label>
                    ))}
                    <button className={roundButton}>Save rubric version</button>
                  </FinalsForm>
                </details>
              ) : (
                rubric && (
                  <ul className="space-y-1 text-sm">
                    {FINALS_CRITERIA.map((criterion, index) => (
                      <li key={criterion}>
                        {criterion} · {rubric.weights[index]}%
                      </li>
                    ))}
                  </ul>
                )
              )}
              {rubric && closed && !started && (
                <FinalsForm role="organizer" action="open" className="mt-3">
                  <button className={roundButton}>Open finals judging</button>
                </FinalsForm>
              )}
            </section>

            <section className={roundCard}>
              <h2 className="text-lg font-bold text-ross-navy">Publication controls</h2>
              <p className="my-2 text-sm text-ink-muted">
                Results: {resultsPublished ? "Published" : "Private draft"} · Gallery:{" "}
                {galleryPublished ? "Published" : "Unpublished"}
              </p>
              {started && !resultsPublished && (
                <details className="mb-3">
                  <summary className="cursor-pointer text-sm font-semibold text-ross-navy">
                    Publish finals results &amp; awards
                  </summary>
                  <FinalsForm role="organizer" action="publish_results" className="mt-2">
                    <p className="text-xs text-ink-muted">
                      Publishes approved main rankings and special awards only. Confidential judge scores and notes
                      are never published.
                    </p>
                    <ReasonInput />
                    <button className={roundButton}>Approve &amp; publish results</button>
                  </FinalsForm>
                </details>
              )}
              {settings && (
                <details className="mb-3">
                  <summary className="cursor-pointer text-sm font-semibold text-ross-navy">
                    {galleryPublished ? "Unpublish public finalist gallery" : "Publish public finalist gallery"}
                  </summary>
                  <FinalsForm role="organizer" action="publish_gallery" className="mt-2">
                    <input type="hidden" name="publish" value={galleryPublished ? "false" : "true"} />
                    <p className="text-xs text-ink-muted">
                      Shows only finalist entries that have both explicit team consent and organizer approval.
                    </p>
                    <ReasonInput />
                    <button className={roundButton}>
                      {galleryPublished ? "Hide public gallery" : "Publish finalist gallery"}
                    </button>
                  </FinalsForm>
                </details>
              )}
              {(resultsPublished || galleryPublished) && (
                <Link href="/finals/gallery" className={`text-sm ${roundLink}`}>
                  View public results &amp; gallery
                </Link>
              )}
            </section>
          </div>

          <section className={`${roundCard} mb-6`}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-ross-navy">Deliberation standings &amp; tie-breaks</h2>
              <a className={`text-sm ${roundLink}`} href="/api/finals/organizer?export" download>
                Download deliberation CSV
              </a>
            </div>
            <p className="mb-3 text-sm text-ink-muted">
              Aggregates eligible completed scorecards only (missing scores are incomplete, not zero; recusals,
              conflicts, and inactive judges are excluded). Tie-break order: Working prototype, then Business
              value, then organizer/judge deliberation.
            </p>
            {ranked.length ? (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-surface-border text-xs uppercase tracking-wider text-ink-muted">
                      <th className="py-2 pr-3">Rank</th>
                      <th className="py-2 pr-3">Team</th>
                      <th className="py-2 pr-3">Reviews</th>
                      <th className="py-2 pr-3">Weighted avg</th>
                      <th className="py-2 pr-3">Prototype</th>
                      <th className="py-2 pr-3">Business value</th>
                      <th className="py-2">Tie / recusal note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-border">
                    {ranked.map(({ team, stats, rank, tieBreak }) => (
                      <tr key={team.id}>
                        <td className="py-2 pr-3 font-bold text-ross-navy">{rank !== null ? `#${rank}` : "—"}</td>
                        <td className="py-2 pr-3 font-semibold text-ross-navy">
                          {formatTeamNumber(team.number)} · {team.name}
                        </td>
                        <td className="py-2 pr-3">
                          {stats.complete}/{stats.eligible}
                          {stats.excluded > 0 ? ` (${stats.excluded} excl.)` : ""}
                        </td>
                        <td className="py-2 pr-3 font-semibold">
                          {stats.average !== null ? `${stats.average.toFixed(1)} / 100` : "Incomplete"}
                        </td>
                        <td className="py-2 pr-3">
                          {stats.prototypeAverage !== null ? `${stats.prototypeAverage.toFixed(2)} / 5` : "—"}
                        </td>
                        <td className="py-2 pr-3">
                          {stats.businessValueAverage !== null
                            ? `${stats.businessValueAverage.toFixed(2)} / 5`
                            : "—"}
                        </td>
                        <td className="py-2 text-xs text-ink-muted">{TIE_LABELS[tieBreak] ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-ink-muted">No finalists found yet.</p>
            )}
          </section>

          <section className={`${roundCard} mb-6`}>
            <h2 className="text-xl font-bold text-ross-navy">Winner selection &amp; awards</h2>
            <p className="mt-1 text-sm text-ink-muted">
              Manage main competition rankings separately from special awards (such as a potential Best Use of
              Devin award subject to sponsor confirmation). Cash amounts are optional until approved.
            </p>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div className="rounded-lg bg-surface-muted p-4">
                <h3 className="font-bold text-ross-navy">Main ranking awards ({mainAwards.length})</h3>
                {mainAwards.length ? (
                  <ul className="mt-2 space-y-2 text-sm">
                    {mainAwards.map((award) => (
                      <li key={award.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-white p-2.5">
                        <div>
                          <p className="font-semibold text-ross-navy">
                            #{award.rank_order} · {award.label} — {formatTeamNumber(award.team_number)} (
                            {award.team_name})
                          </p>
                          <p className="text-xs text-ink-muted">
                            Cash: {formatCashAmount(award.cash_amount_cents) ?? "Pending approval"}
                            {award.notes ? ` · ${award.notes}` : ""}
                          </p>
                        </div>
                        {!resultsPublished && (
                          <FinalsForm role="organizer" action="remove_award">
                            {id(award.id)}
                            <button className="text-xs font-semibold text-red-800 underline">Remove</button>
                          </FinalsForm>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-ink-muted">No main ranking awards recorded.</p>
                )}
              </div>

              <div className="rounded-lg bg-surface-muted p-4">
                <h3 className="font-bold text-ross-navy">Special awards ({specialAwards.length})</h3>
                {specialAwards.length ? (
                  <ul className="mt-2 space-y-2 text-sm">
                    {specialAwards.map((award) => (
                      <li key={award.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-white p-2.5">
                        <div>
                          <p className="font-semibold text-ross-navy">
                            {award.label} — {formatTeamNumber(award.team_number)} ({award.team_name})
                          </p>
                          <p className="text-xs text-ink-muted">
                            Cash: {formatCashAmount(award.cash_amount_cents) ?? "Pending approval"} ·{" "}
                            {award.sponsor_confirmed ? "Sponsor confirmed" : "Pending sponsor confirmation"}
                            {award.notes ? ` · ${award.notes}` : ""}
                          </p>
                        </div>
                        {!resultsPublished && (
                          <FinalsForm role="organizer" action="remove_award">
                            {id(award.id)}
                            <button className="text-xs font-semibold text-red-800 underline">Remove</button>
                          </FinalsForm>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-ink-muted">No special awards recorded.</p>
                )}
              </div>
            </div>

            {started && !resultsPublished && finalistTeams.length > 0 && (
              <details className="mt-4 border-t border-surface-border pt-4 text-sm">
                <summary className="cursor-pointer font-semibold text-ross-navy">Add or update an award</summary>
                <FinalsForm role="organizer" action="save_award" className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="block font-semibold text-ross-navy">
                    Finalist team
                    <select className={roundField} name="team" required defaultValue="">
                      <option value="" disabled>
                        Select a finalist team
                      </option>
                      {finalistTeams.map((team) => (
                        <option key={team.id} value={team.id}>
                          {formatTeamNumber(team.number)} · {team.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block font-semibold text-ross-navy">
                    Award track
                    <select className={roundField} name="category" required defaultValue="main">
                      <option value="main">Main ranking</option>
                      <option value="special">Special award</option>
                    </select>
                  </label>
                  <label className="block font-semibold text-ross-navy">
                    Display order
                    <input
                      className={roundField}
                      name="rank_order"
                      type="number"
                      min={1}
                      max={99}
                      required
                      defaultValue={1}
                    />
                  </label>
                  <label className="block font-semibold text-ross-navy">
                    Award label
                    <input
                      className={roundField}
                      name="label"
                      required
                      maxLength={120}
                      placeholder="1st Place or Best Use of Devin"
                    />
                  </label>
                  <label className="block font-semibold text-ross-navy">
                    Approved cash amount (USD, optional)
                    <input className={roundField} name="cash_dollars" placeholder="2500" />
                  </label>
                  <label className="block font-semibold text-ross-navy">
                    Notes (optional)
                    <input className={roundField} name="notes" maxLength={1000} />
                  </label>
                  <label className="flex items-center gap-2 sm:col-span-2 lg:col-span-3">
                    <input type="checkbox" name="sponsor_confirmed" value="yes" />
                    Sponsor confirmed (for sponsor-backed special awards such as Best Use of Devin)
                  </label>
                  <div>
                    <button className={roundButton}>Save award</button>
                  </div>
                </FinalsForm>
              </details>
            )}
          </section>

          <h2 className="mb-3 text-xl font-bold text-ross-navy">Finalist teams, schedules &amp; scorecards</h2>
          <div className="space-y-4">
            {ranked.length ? (
              ranked.map((item) => (
                <FinalistCard
                  key={item.team.id}
                  item={item}
                  judges={state.judges}
                  closed={closed}
                  resultsPublished={resultsPublished}
                  liveDemoRequested={settings?.live_demo_requested ?? false}
                />
              ))
            ) : (
              <p className="text-sm text-ink-muted">No finalist teams have been approved yet.</p>
            )}
          </div>
        </>
      )}
    </>
  );
}
