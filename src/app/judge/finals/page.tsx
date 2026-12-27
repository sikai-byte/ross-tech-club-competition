import Link from "next/link";
import { FinalsForm } from "@/components/finals/form";
import { ReasonInput, RoundHeading, roundButton, roundCard, roundField, roundLink } from "@/components/round1/ui";
import { SignOutButton } from "@/components/sign-out-button";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import { FINALS_CRITERIA, finalsReviewTotal, type JudgeFinalsReview } from "@/lib/finals/model";
import { finalsPage } from "@/lib/finals/server";
import { round1Enabled } from "@/lib/round1/server";
import { formatEasternTime } from "@/lib/teams/status";

export const dynamic = "force-dynamic";

function FinalsScorecard({ review }: { review: JudgeFinalsReview }) {
  const total = finalsReviewTotal(review.weights, review.scores);
  const pastDue = Date.parse(review.due_at) <= Date.now();
  const locked = review.closed || Boolean(review.submitted_at) || pastDue;

  return (
    <article className={roundCard}>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-ink-muted">
            {review.schedule
              ? `Demo slot #${review.schedule.slot_order}${review.schedule.room ? ` · ${review.schedule.room}` : ""}`
              : "Finals evaluation"}
          </p>
          <h3 className="mt-1 text-xl font-bold text-ross-navy">
            {formatTeamNumber(review.number)} · {review.name}
          </h3>
          <p className="mt-1 text-sm text-ink-muted">
            Due <time dateTime={review.due_at}>{formatEasternTime(review.due_at)}</time> · Rubric v
            {review.rubric_version} · Submission v{review.submission.version}
          </p>
          {review.schedule && (
            <p className="mt-1 text-sm font-medium text-ross-navy">
              Live demo:{" "}
              <time dateTime={review.schedule.starts_at}>{formatEasternTime(review.schedule.starts_at)}</time> –{" "}
              <time dateTime={review.schedule.ends_at}>{formatEasternTime(review.schedule.ends_at)}</time>
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-3 text-sm">
          <a
            className={roundLink}
            href={review.submission.repo_url}
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub repo
          </a>
          <a
            className={roundLink}
            href={review.submission.walkthrough_url}
            target="_blank"
            rel="noopener noreferrer"
          >
            2-min walkthrough
          </a>
          {review.submission.live_demo_url && (
            <a
              className={roundLink}
              href={review.submission.live_demo_url}
              target="_blank"
              rel="noopener noreferrer"
            >
              Live demo
            </a>
          )}
        </div>
      </header>

      {(review.submission.demo_instructions || review.submission.access_notes) && (
        <div className="mb-4 space-y-1 rounded-lg bg-surface-muted p-3 text-sm text-ink-muted">
          {review.submission.demo_instructions && (
            <p className="whitespace-pre-wrap">
              <strong className="text-ross-navy">Demo instructions:</strong> {review.submission.demo_instructions}
            </p>
          )}
          {review.submission.access_notes && (
            <p>
              <strong className="text-ross-navy">Access note:</strong> {review.submission.access_notes}
            </p>
          )}
        </div>
      )}

      <FinalsForm role="judge" action="draft_review">
        <input type="hidden" name="id" value={review.id} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FINALS_CRITERIA.map((criterion, index) => (
            <label
              className="rounded-lg bg-surface-muted p-3 text-sm font-semibold text-ross-navy"
              key={criterion}
            >
              {criterion} · {review.weights[index]}%
              <select
                className={roundField}
                name="score"
                disabled={locked}
                defaultValue={review.scores?.[index] ?? 0}
              >
                <option value={0}>Not scored</option>
                {[1, 2, 3, 4, 5].map((score) => (
                  <option key={score} value={score}>
                    {score} / 5
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <label className="block text-sm font-semibold text-ross-navy">
          Confidential judge notes
          <textarea
            className={roundField}
            name="notes"
            disabled={locked}
            maxLength={4000}
            rows={3}
            defaultValue={review.notes}
          />
        </label>
        <p className="text-sm text-ink-muted">
          Weighted score: {total === null ? "Incomplete" : `${total.toFixed(1)} / 100`}
          {review.submitted_at && ` · Locked ${formatEasternTime(review.submitted_at)}`}
          {!review.submitted_at && (review.closed ? " · Judging closed" : pastDue ? " · Past due" : "")}
        </p>
        {!locked && (
          <div className="flex flex-wrap gap-3">
            <button className="rounded-md border border-ross-navy px-4 py-2 text-sm font-semibold text-ross-navy">
              Save draft
            </button>
            <button value="submit_review" className={roundButton}>
              Submit and lock
            </button>
          </div>
        )}
      </FinalsForm>

      {!review.closed && (
        <details className="mt-3 border-t border-surface-border pt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-ross-navy">
            Report conflict &amp; recuse
          </summary>
          <FinalsForm role="judge" action="recuse" className="mt-2">
            <input type="hidden" name="id" value={review.id} />
            <ReasonInput />
            <button className={roundButton}>Recuse from evaluation</button>
          </FinalsForm>
        </details>
      )}
    </article>
  );
}

export default async function JudgeFinalsPage() {
  const { db, scope } = await finalsPage("judge");
  const { data, error } = await db.rpc("finals_read", { ...scope, p_view: "judge" });
  const reviews = (data ?? []) as JudgeFinalsReview[];

  return (
    <main id="main-content" className="min-h-screen bg-surface-muted p-5 sm:p-8">
      <div className="mx-auto max-w-5xl">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {round1Enabled() ? (
            <Link href="/judge/round1" className={`text-sm ${roundLink}`}>
              Switch to Round 1 reviews
            </Link>
          ) : (
            <span />
          )}
          <SignOutButton />
        </div>
        <RoundHeading eyebrow="Judge workspace · Finals" title="Live finals scorecard">
          Score your assigned finalist teams independently from 1 to 5 on each criterion. You can see only your
          assigned finalists and your own confidential scores and notes.
        </RoundHeading>

        {error ? (
          <p role="alert">Finals scorecards are unavailable. Try again later.</p>
        ) : (
          [
            { completed: false, label: "Assigned finalists" },
            { completed: true, label: "Completed scorecards" },
          ].map(({ completed, label }) => {
            const group = reviews.filter((review) => Boolean(review.submitted_at) === completed);
            return (
              <section key={label} className="mb-6 space-y-3">
                <h2 className="text-lg font-bold text-ross-navy">
                  {label} ({group.length})
                </h2>
                {group.length ? (
                  group.map((review) => <FinalsScorecard key={review.id} review={review} />)
                ) : (
                  <p className="text-sm text-ink-muted">
                    No {completed ? "completed scorecards" : "active finals assignments"}.
                  </p>
                )}
              </section>
            );
          })
        )}
      </div>
    </main>
  );
}
