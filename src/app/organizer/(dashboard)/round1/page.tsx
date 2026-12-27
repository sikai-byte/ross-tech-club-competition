import Link from "next/link";
import { Round1Form } from "@/components/round1/form";
import { DueInput, PaperInput, ReasonInput, RoundHeading, roundButton, roundCard, roundField, roundLink } from "@/components/round1/ui";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import { ROUND1_CRITERIA, ROUND1_WEIGHTS, summarizeReviews, type Deliberation } from "@/lib/round1/model";
import { round1Page } from "@/lib/round1/server";
import { formatEasternTime } from "@/lib/teams/status";

const id = (value: string) => <input type="hidden" name="id" value={value} />;

function TeamDeliberation({ team, judges, started, closed, published }: {
  team: Deliberation["teams"][number];
  judges: Deliberation["judges"];
  started: boolean; closed: boolean; published: boolean;
}) {
  const paper = team.versions[0];
  const stats = summarizeReviews(team.reviews);
  return <article className={roundCard}>
    <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-lg font-bold text-ross-navy">{formatTeamNumber(team.number)} · {team.name}</h3>
        <p className="mt-1 text-sm text-ink-muted">{!paper ? "Missing submission" : `Version ${paper.version} · ${paper.late ? "Late override" : "Received on time"}`}
          {!team.confirmed && " · No longer registered"}{team.selected && (published ? " · Published finalist" : " · Finalist draft")}</p>
      </div>
      <div className="rounded-lg bg-surface-muted px-3 py-2 text-sm text-ross-navy">
        <b>{stats.average === null ? "No completed score" : `${stats.average.toFixed(1)} / 100 average`}</b>
        <p>{stats.complete}/{stats.eligible} eligible reviews complete · {team.reviews.length} entries</p>
      </div>
    </header>
    {paper && <div className="space-y-3 border-t border-surface-border py-3 text-sm">
      <p>{paper.anonymity_checked_at ? "Anonymity checked" : "Anonymity check pending"}</p>
      <ul className="space-y-1">
        {team.versions.map((version) => <li key={version.id}>
          <a className={roundLink} href={`/api/round1/organizer?id=${version.id}`}>Download v{version.version}{version === paper ? " (current)" : " (archived)"}</a>
          {" · "}{version.pages} pages · {formatEasternTime(version.created_at)} · {version.late ? "Late" : "On time"}
        </li>)}
      </ul>
      {team.confirmed && closed && !published && !paper.anonymity_checked_at && <Round1Form role="organizer" action="check_anonymity">
        <input type="hidden" name="paper" value={paper.id} />
        <p>Inspect the PDF contents and metadata for authorship, contact details, and identifying links before approving.</p>
        <button className={roundButton}>Confirm anonymity check</button>
      </Round1Form>}
    </div>}
    {team.confirmed && closed && !published && !paper?.frozen_at && <details className="border-t border-surface-border py-3 text-sm">
      <summary className="cursor-pointer font-semibold text-ross-navy">Accept late PDF with override</summary>
      <Round1Form role="organizer" action="override_paper" className="mt-3">
        <input type="hidden" name="team" value={team.id} />
        <PaperInput /><ReasonInput />
        <button className={roundButton}>Record late version</button>
      </Round1Form>
    </details>}
    <details open={team.reviews.length > 0} className="border-t border-surface-border py-3 text-sm">
      <summary className="cursor-pointer font-semibold text-ross-navy">Assignment matrix and reviews ({team.reviews.length})</summary>
      {team.reviews.length ? <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {team.reviews.map((review) => <li key={review.id} className="space-y-2 break-words rounded-lg bg-surface-muted p-3">
          <p className="font-semibold text-ross-navy">{review.email}</p>
          <p>{review.state === "conflict" ? "Conflict" : review.state === "recused" ? "Recused"
            : !review.eligible ? "Inactive judge" : review.submitted_at ? `Completed · ${review.total?.toFixed(1)} / 100`
              : `Incomplete · due ${formatEasternTime(review.due_at)}`}</p>
          {review.reason && <p>{review.reason}</p>}
          {review.scores && <p>{review.scores.map((score, index) => `${ROUND1_CRITERIA[index]}: ${score || "—"}`).join(" · ")}</p>}
          {review.notes && <p className="whitespace-pre-wrap">{review.notes}</p>}
          {review.eligible && !published && <details>
            <summary className="cursor-pointer font-semibold">Manage review</summary>
            <Round1Form role="organizer" action={review.submitted_at ? "reopen" : "reschedule"} className="mt-2">
              {id(review.id)}<DueInput label="New review deadline" /><ReasonInput />
              <button className={roundButton}>{review.submitted_at ? "Reopen locked review" : "Change review deadline"}</button>
            </Round1Form>
            <Round1Form role="organizer" action="exclude" className="mt-2">
              {id(review.id)}<ReasonInput />
              <button className={roundButton}>Exclude for conflict</button>
            </Round1Form>
          </details>}
        </li>)}
      </ul> : <p className="mt-2 text-ink-muted">No judges assigned.</p>}
      {team.confirmed && closed && !published && paper && judges.some((judge) => !team.reviews.some((review) => review.judge_id === judge.id))
        && <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {(paper.anonymity_checked_at ? ["assign", "conflict"] : ["conflict"]).map((action) => <Round1Form key={action}
            role="organizer" action={action} className="rounded-lg border border-surface-border p-3">
            <input type="hidden" name="paper" value={paper.id} />
            <label className="block font-semibold text-ross-navy">{action === "assign" ? "Assign judge" : "Record conflict"}
              <select className={roundField} name="judge" required defaultValue="">
                <option value="" disabled>Select a judge</option>
                {judges.filter((judge) => !team.reviews.some((review) => review.judge_id === judge.id))
                  .map((judge) => <option key={judge.id} value={judge.id}>{judge.email}</option>)}
              </select>
            </label>
            <DueInput label="Review deadline" />
            {action === "conflict" && <ReasonInput />}
            <button className={roundButton}>{action === "assign" ? "Save assignment" : "Save conflict"}</button>
          </Round1Form>)}
        </div>}
    </details>
    {started && !published && (team.confirmed || team.selected) && <Round1Form role="organizer" action={team.selected ? "unselect" : "select"} className="border-t border-surface-border pt-3">
      <input type="hidden" name="team" value={team.id} />
      <button className={roundButton}>{team.selected ? "Remove from finalist draft" : "Add to finalist draft"}</button>
    </Round1Form>}
  </article>;
}

export default async function OrganizerRound1Page() {
  const { db, scope } = await round1Page("organizer");
  const { data, error } = await db.rpc("round1_read", { ...scope, p_view: "organizer" });
  const state = data as Deliberation | null;
  const settings = state?.settings;
  const started = !!settings?.opened_at;
  const published = !!settings?.published_at;
  const closed = !!settings && Date.parse(settings.submission_due_at) <= Date.now();
  const rubric = state?.rubrics[0];
  const registeredTeams = state?.teams.filter((team) => team.confirmed) ?? [];

  return <>
    <RoundHeading eyebrow="Organizer workspace · Round 1" title="Submissions & deliberation">
      Manage the deadline, confirm anonymity and assign independent reviews. Scores inform deliberation; only your approved list advances.
    </RoundHeading>
    {error || !state ? <p role="alert">Round 1 data is unavailable. Try again later.</p> : <>
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <section className={roundCard}>
          <h2 className="text-lg font-bold text-ross-navy">Submission deadline</h2>
          <p className="my-2 text-sm text-ink-muted">{settings ? formatEasternTime(settings.submission_due_at) : "Not configured"}</p>
          {!started && !state.teams.some((team) => team.versions.length) && <Round1Form role="organizer" action="configure">
            <DueInput label="Submission deadline" /><button className={roundButton}>Save deadline</button>
          </Round1Form>}
          <p className="text-sm text-ink-muted">{registeredTeams.filter((team) => team.versions.length).length}/{registeredTeams.length} teams received</p>
        </section>
        <section className={roundCard}>
          <h2 className="text-lg font-bold text-ross-navy">Review rubric</h2>
          <p className="my-2 text-sm text-ink-muted">{rubric ? `Version ${rubric.version} · ${started ? "Locked" : "Draft"}` : "Draft weights · not yet saved"}</p>
          {settings && !started ? <details open={!rubric}>
            <summary className="mb-2 cursor-pointer text-sm font-semibold text-ross-navy">Save a rubric version</summary>
            <Round1Form role="organizer" action="rubric">
              {ROUND1_CRITERIA.map((criterion, index) => <label key={criterion} className="block text-sm">{criterion} (%)
                <input className={roundField} name="weight" type="number" min={1} max={100} required defaultValue={rubric?.weights[index] ?? ROUND1_WEIGHTS[index]} />
              </label>)}
              <button className={roundButton}>Save rubric version</button>
            </Round1Form>
          </details> : rubric && <ul className="space-y-1 text-sm">{ROUND1_CRITERIA.map((criterion, i) =>
            <li key={criterion}>{criterion} · {rubric.weights[i]}%</li>)}</ul>}
          {rubric && closed && !started && <Round1Form role="organizer" action="open" className="mt-3">
            <button className={roundButton}>Open blind review</button>
          </Round1Form>}
        </section>
        <section className={roundCard}>
          <h2 className="text-lg font-bold text-ross-navy">Finalist approval</h2>
          <p className="my-2 text-sm text-ink-muted">{state.teams.filter((team) => team.selected).length} selected · {published ? "Published" : "Private draft"}</p>
          {started && !published && <details>
            <summary className="cursor-pointer text-sm font-semibold text-ross-navy">Approve and publish</summary>
            <Round1Form role="organizer" action="publish" className="mt-2">
              <p className="text-sm">Publishes team numbers only and releases private team outcomes. This closes review.</p>
              <ReasonInput /><button className={roundButton}>Approve and publish finalists</button>
            </Round1Form>
          </details>}
          {published && <Link href="/round1/finalists" className={roundLink}>View published finalist list</Link>}
        </section>
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-ross-navy">Team submissions &amp; reviews</h2>
        <a className={roundLink} href="/api/round1/organizer?export" download>Download deliberation CSV</a>
      </div>
      <p className="mb-4 text-sm text-ink-muted">The average excludes incomplete, recused, conflicted, and inactive-judge reviews. Missing scores are not zero.</p>
      <div className="space-y-4">{state.teams.length ? state.teams.map((team) => <TeamDeliberation key={team.id}
        team={team} judges={state.judges} closed={closed} started={started} published={published} />)
        : <p>No registered teams.</p>}</div>
    </>}
  </>;
}
