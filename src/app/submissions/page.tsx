import Link from "next/link";
import { ParticipantPage } from "@/components/participant-page";
import { Round1Form } from "@/components/round1/form";
import { PaperInput, roundButton, roundCard, roundLink } from "@/components/round1/ui";
import { APPROVED_EVENT_DEFAULTS } from "@/lib/config/event-defaults";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import { round1Page } from "@/lib/round1/server";
import type { ParticipantRound1 } from "@/lib/round1/model";
import { formatEasternTime } from "@/lib/teams/status";

export const dynamic = "force-dynamic";

export default async function SubmissionsPage() {
  const { ctx, db, scope } = await round1Page("participant");
  const { data, error } = await db.rpc("round1_read", { ...scope, p_view: "participant" });
  const team = data as ParticipantRound1 | null;

  return <ParticipantPage user={ctx} event={APPROVED_EVENT_DEFAULTS} eyebrow="Participant workspace · Round 1"
    title="White paper submission" description="Submit an anonymized PDF. Only the current version advances to blind review.">
    {error ? <p role="alert">Submissions are unavailable. Try again later.</p>
      : !team ? <section className={roundCard}>Round 1 submissions are available to registered teams. <Link href="/team" className={roundLink}>View your team</Link>.</section>
      : <div className="grid gap-5 md:grid-cols-2">
        <section className={roundCard}>
          <p className="text-xs font-bold uppercase tracking-widest text-ink-muted">{formatTeamNumber(team.number)}</p>
          <h2 className="my-2 text-xl font-bold text-ross-navy">Submission status</h2>
          <p className="text-sm text-ink-muted">{team.deadline ? <>Due <time dateTime={team.deadline}>{formatEasternTime(team.deadline)}</time></> : "The submission deadline has not been configured."}</p>
          {team.current ? <div className="mt-4 space-y-2 rounded-lg bg-surface-muted p-4 text-sm">
            <p className="font-semibold text-ross-navy">Version {team.current.version} · {team.current.late ? "Accepted late" : "Received"}</p>
            <p><time dateTime={team.current.created_at}>{formatEasternTime(team.current.created_at)}</time></p>
            <p>Receipt: <code className="break-all">{team.current.id}</code></p>
            <a className={roundLink} href={`/api/round1/participant?id=${team.current.id}`}>Download current PDF</a>
          </div> : <p className="mt-4 text-sm font-semibold text-ross-navy">No paper received.</p>}
          {team.history.length > 0 && <div className="mt-4">
            <h3 className="font-semibold text-ross-navy">Earlier receipts</h3>
            <ul className="mt-2 space-y-2 text-sm">
              {team.history.map((paper) => <li key={paper.id} className="rounded-lg bg-surface-muted p-3">
                <p className="font-semibold text-ross-navy">Version {paper.version} · {paper.late ? "Accepted late" : "On time"}</p>
                <p><time dateTime={paper.created_at}>{formatEasternTime(paper.created_at)}</time></p>
                <p>Receipt: <code className="break-all">{paper.id}</code></p>
              </li>)}
            </ul>
          </div>}
          {team.outcome && <p className="mt-4 font-semibold text-ross-navy">{team.outcome === "finalist"
            ? "Your team advanced to the finals." : "Your team was not selected for the finals."}</p>}
        </section>
        <section className={roundCard}>
          <h2 className="text-xl font-bold text-ross-navy">{team.current ? "Replace your paper" : "Submit your paper"}</h2>
          <p className="my-3 text-sm text-ink-muted">Use only {formatTeamNumber(team.number)}. Remove names, emails, identifying links and affiliations from the text, filename and PDF metadata. Check the exported PDF before uploading.</p>
          <p className="mb-4 text-sm font-semibold text-ross-navy">One PDF · 5 pages maximum · up to 3 MiB</p>
          {team.canSubmit ? <Round1Form role="participant" action="submit_paper">
            <PaperInput />
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="anonymity_confirmed" value="yes" required className="mt-1" />
              I checked the PDF and its metadata for identifying information.</label>
            <button className={roundButton}>{team.current ? "Upload replacement" : "Submit PDF"}</button>
          </Round1Form> : <p className="text-sm text-ink-muted">Only the team captain can upload before the deadline. Contact the organizers if you need help.</p>}
        </section>
      </div>}
  </ParticipantPage>;
}
