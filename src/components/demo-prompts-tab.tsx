"use client";

import { useState } from "react";
import { Clock, FileText, Lock, Unlock } from "lucide-react";

type ReleaseStage = "before_r1" | "r1_open" | "r2_open";

const STAGE_MAP: Record<ReleaseStage, { label: string; simulatedClock: string }> = {
  before_r1: {
    label: "Before Round 1 Release",
    simulatedClock: "Thu Jan 21, 2027 · 11:59 PM ET (Registration Closes)",
  },
  r1_open: {
    label: "Round 1 Open (Round 2 Locked)",
    simulatedClock: "Fri Jan 22, 2027 · 3:15 PM ET",
  },
  r2_open: {
    label: "Round 1 & Round 2 Open",
    simulatedClock: "Tue Feb 9, 2027 · 12:05 AM ET",
  },
};

const STAGE_KEYS: ReleaseStage[] = ["before_r1", "r1_open", "r2_open"];

export function DemoPromptsTab() {
  const [stage, setStage] = useState<ReleaseStage>("r1_open");
  const currentStage = STAGE_MAP[stage];

  const r1Unlocked = stage === "r1_open" || stage === "r2_open";
  const r2Unlocked = stage === "r2_open";

  return (
    <section aria-label="Scheduled prompt release preview" className="mt-8 space-y-6">
      {/* Time simulator bar */}
      <div className="rounded-xl border border-surface-border bg-white p-6 shadow-card">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <h2 className="font-display text-lg font-bold text-ross-navy">
              Scheduled Prompt Release Simulator
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              In production, Postgres RLS and private Storage block reading prompt files until{" "}
              <code className="font-mono text-[11px] text-ross-navy">now() &gt;= release_at</code>{" "}
              (with organizer hold/release overrides). Switch timestamps below to preview each state.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {STAGE_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setStage(key)}
                className={`inline-flex min-h-[44px] items-center rounded-md border px-3.5 text-xs font-semibold transition-colors ${
                  stage === key
                    ? "border-ross-navy bg-ross-navy text-white"
                    : "border-surface-border bg-white text-ross-navy hover:bg-surface-muted"
                }`}
              >
                {STAGE_MAP[key].label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 inline-flex items-center gap-2 rounded-md bg-surface-muted px-3 py-1.5 font-mono text-xs text-ross-navy">
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Simulated competition clock: {currentStage.simulatedClock}</span>
        </div>
      </div>

      {/* Round 1 & Round 2 prompt cards */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Round 1 Prompt */}
        <article className="rounded-xl border border-surface-border bg-white p-6 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ross-maize-dark">
                Round 1 · Qualifying Submission
              </p>
              <h3 className="mt-1 font-display text-lg font-bold text-ross-navy">
                Round 1 Case Prompt &amp; Starter Pack
              </h3>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                r1Unlocked
                  ? "bg-emerald-50 text-emerald-800"
                  : "bg-surface-muted text-ink-muted"
              }`}
            >
              {r1Unlocked ? (
                <>
                  <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                  Released
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Scheduled
                </>
              )}
            </span>
          </div>

          <p className="mt-2 font-mono text-xs tabular-nums text-ink-muted">
            Release: Fri Jan 22, 2027 · 3:00 PM ET · Submission due: Fri Feb 5, 2027 · 3:00 PM ET
          </p>

          {r1Unlocked ? (
            <div className="mt-5 space-y-4 rounded-lg border border-emerald-200 bg-emerald-50/50 p-4">
              <div className="flex items-start gap-2.5">
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-ross-navy" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold text-ross-navy">
                    Synthetic Prompt Placeholder — Round 1 Product Brief
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-ink">
                    (Placeholder demo text — the real competition prompt is never stored in demo
                    code.) Teams design an AI-assisted workflow for a fictional mid-market
                    operations team, submit an anonymized 5-page PDF brief, and outline product
                    architecture, user adoption risks, and success metrics.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-md border border-surface-border bg-white px-3 py-1.5 font-mono font-medium text-ross-navy">
                  round1-synthetic-brief.pdf (preview)
                </span>
                <span className="rounded-md border border-surface-border bg-white px-3 py-1.5 font-mono font-medium text-ross-navy">
                  synthetic-dataset.csv (preview)
                </span>
              </div>
            </div>
          ) : (
            <div className="mt-5 rounded-lg border border-dashed border-surface-border bg-surface-muted p-5 text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Unlocks automatically in
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ross-navy">
                00d : 15h : 01m
              </p>
              <p className="mt-2 text-xs text-ink-muted">
                Prompt text and attachments are withheld server-side until kickoff release.
              </p>
            </div>
          )}
        </article>

        {/* Round 2 (Finals) Prompt */}
        <article className="rounded-xl border border-surface-border bg-white p-6 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ross-maize-dark">
                Round 2 · Live Finals
              </p>
              <h3 className="mt-1 font-display text-lg font-bold text-ross-navy">
                Round 2 Finals Build Prompt &amp; Demo Criteria
              </h3>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                r2Unlocked
                  ? "bg-emerald-50 text-emerald-800"
                  : "bg-surface-muted text-ink-muted"
              }`}
            >
              {r2Unlocked ? (
                <>
                  <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                  Released
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Scheduled
                </>
              )}
            </span>
          </div>

          <p className="mt-2 font-mono text-xs tabular-nums text-ink-muted">
            Release: Tue Feb 9, 2027 · 12:00 AM ET (Finalists announced Mon Feb 8 by 11:59 PM ET)
          </p>

          {r2Unlocked ? (
            <div className="mt-5 space-y-4 rounded-lg border border-emerald-200 bg-emerald-50/50 p-4">
              <div className="flex items-start gap-2.5">
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-ross-navy" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold text-ross-navy">
                    Synthetic Prompt Placeholder — Round 2 Finals Extension
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-ink">
                    (Placeholder demo text.) Finalist teams ship a working prototype with Devin,
                    incorporate a new synthetic compliance constraint, and complete two deliverables:
                    a 3–5 minute walkthrough video + private GitHub repository link due Wed Feb 17 at
                    11:59 PM ET, followed by the live walkthrough at Ross on Fri Feb 19 (8:30–11:30 AM ET).
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-md border border-surface-border bg-white px-3 py-1.5 font-mono font-medium text-ross-navy">
                  round2-finals-addendum.pdf (preview)
                </span>
                <span className="rounded-md border border-surface-border bg-white px-3 py-1.5 font-mono font-medium text-ross-navy">
                  live-demo-checklist.pdf (preview)
                </span>
              </div>
            </div>
          ) : (
            <div className="mt-5 rounded-lg border border-dashed border-surface-border bg-surface-muted p-5 text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Unlocks automatically in
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ross-navy">
                {stage === "before_r1" ? "18d : 00h : 01m" : "17d : 08h : 45m"}
              </p>
              <p className="mt-2 text-xs text-ink-muted">
                Restricted to advancing finalist teams and unlocked on schedule by server-side RLS.
              </p>
            </div>
          )}
        </article>
      </div>
    </section>
  );
}
