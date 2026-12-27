import Link from "next/link";
import { Round1Form } from "@/components/round1/form";
import { ReasonInput, RoundHeading, roundButton, roundCard, roundField, roundLink } from "@/components/round1/ui";
import { SignOutButton } from "@/components/sign-out-button";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import { finalsEnabled } from "@/lib/finals/server";
import { ROUND1_CRITERIA, reviewTotal, type JudgeReview } from "@/lib/round1/model";
import { round1Page } from "@/lib/round1/server";
import { formatEasternTime } from "@/lib/teams/status";

export const dynamic = "force-dynamic";

function Review({ review }: { review: JudgeReview }) {
  const total = reviewTotal(review.weights, review.scores);
  const pastDue = Date.parse(review.due_at) <= Date.now();
  const locked = review.closed || !!review.submitted_at || pastDue;
  return <article className={roundCard}>
    <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-xl font-bold text-ross-navy">{formatTeamNumber(review.number)}</h3>
        <p className="mt-1 text-sm text-ink-muted">Due <time dateTime={review.due_at}>{formatEasternTime(review.due_at)}</time> · Rubric v{review.rubric_version}</p>
      </div>
      <a className={roundLink} href={`/api/round1/judge?id=${review.id}`}>Download anonymized PDF</a>
    </header>
    <Round1Form role="judge" action="draft_review">
      <input type="hidden" name="id" value={review.id} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ROUND1_CRITERIA.map((criterion, i) => <label className="rounded-lg bg-surface-muted p-3 text-sm font-semibold text-ross-navy" key={criterion}>
          {criterion} · {review.weights[i]}%
          <select className={roundField} name="score" disabled={locked} defaultValue={review.scores?.[i] ?? 0}>
            <option value={0}>Not scored</option>
            {[1, 2, 3, 4, 5].map((score) => <option key={score} value={score}>{score} / 5</option>)}
          </select>
        </label>)}
      </div>
      <label className="block text-sm font-semibold text-ross-navy">Independent reviewer notes
        <textarea className={roundField} name="notes" disabled={locked} maxLength={4000} rows={3} defaultValue={review.notes} />
      </label>
      <p className="text-sm text-ink-muted">Saved score: {total === null ? "Incomplete" : `${total.toFixed(1)} / 100`}
        {review.submitted_at && ` · Locked ${formatEasternTime(review.submitted_at)}`}
        {!review.submitted_at && (review.closed ? " · Review closed" : pastDue ? " · Past due" : "")}</p>
      {!locked && <div className="flex flex-wrap gap-3">
        <button className="rounded-md border border-ross-navy px-4 py-2 text-sm font-semibold text-ross-navy">Save draft</button>
        <button value="submit_review" className={roundButton}>Submit and lock</button>
      </div>}
    </Round1Form>
    {!review.closed && <details className="mt-3 border-t border-surface-border pt-3 text-sm">
      <summary className="cursor-pointer font-semibold text-ross-navy">Report conflict &amp; recuse</summary>
      <Round1Form role="judge" action="recuse" className="mt-2">
        <input type="hidden" name="id" value={review.id} />
        <ReasonInput />
        <button className={roundButton}>Recuse from review</button>
      </Round1Form>
    </details>}
  </article>;
}

export default async function JudgeRound1Page() {
  const { db, scope } = await round1Page("judge");
  const { data, error } = await db.rpc("round1_read", { ...scope, p_view: "judge" });
  const reviews = (data ?? []) as JudgeReview[];
  return <main id="main-content" className="min-h-screen bg-surface-muted p-5 sm:p-8">
    <div className="mx-auto max-w-5xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {finalsEnabled() ? <Link href="/judge/finals" className={`text-sm ${roundLink}`}>Switch to Finals scorecards</Link> : <span />}
        <SignOutButton />
      </div>
      <RoundHeading eyebrow="Judge workspace · Round 1" title="Blind white paper review">
        You can see only your assigned papers and your own scores and notes. Score each criterion from 1 to 5; the rubric weights scale the total to 100.
      </RoundHeading>
      {error ? <p role="alert">Reviews are unavailable. Try again later.</p> : (
        [{ completed: false, label: "Assigned reviews" }, { completed: true, label: "Completed reviews" }].map(({ completed, label }) => {
          const group = reviews.filter((review) => Boolean(review.submitted_at) === completed);
          return <section key={label} className="mb-6 space-y-3">
            <h2 className="text-lg font-bold text-ross-navy">{label} ({group.length})</h2>
            {group.length ? group.map((review) => <Review key={review.id} review={review} />)
              : <p className="text-sm text-ink-muted">No {completed ? "completed reviews" : "active assignments"}.</p>}
          </section>;
        })
      )}
    </div>
  </main>;
}
