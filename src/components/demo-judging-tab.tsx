"use client";

import { useState } from "react";
import { CheckCircle2, Lock, MessageSquare, RotateCcw, Send } from "lucide-react";

type JudgingRound = "round1" | "round2";

interface RubricCriterion {
  id: string;
  label: string;
  weight: number;
  description: string;
}

interface PeerScore {
  judge: string;
  scores: Record<string, number>;
  comment: string;
}

interface DemoComment {
  id: string;
  author: string;
  timestamp: string;
  body: string;
}

const ROUND_CONFIG: Record<
  JudgingRound,
  {
    label: string;
    submissionTitle: string;
    artifactNote: string;
    criteria: RubricCriterion[];
    peers: PeerScore[];
    initialComments: DemoComment[];
  }
> = {
  round1: {
    label: "Round 1 · Blind Review (Team 01)",
    submissionTitle: "Team 01 — Anonymized PDF Submission (v2 · Frozen)",
    artifactNote: "Identity hidden during Round 1 blind review. Assigned to 3 judges.",
    criteria: [
      {
        id: "problem",
        label: "Problem Framing & User Insight",
        weight: 25,
        description: "Clarity of target workflow, pain points, and scope.",
      },
      {
        id: "product",
        label: "Product Design & Feasibility",
        weight: 30,
        description: "Practicality of solution architecture and AI workflow.",
      },
      {
        id: "impact",
        label: "Business Impact & Metrics",
        weight: 25,
        description: "Quantified ROI, adoption plan, and guardrails.",
      },
      {
        id: "clarity",
        label: "Executive Communication",
        weight: 20,
        description: "Conciseness and clarity of the 5-page brief.",
      },
    ],
    peers: [
      {
        judge: "Judge B (External PM)",
        scores: { problem: 9, product: 9, impact: 8, clarity: 8 },
        comment:
          "Strong user discovery and crisp failure-mode analysis. Would probe pricing sensitivity in Finals.",
      },
      {
        judge: "Judge C (Alumni Eng Lead)",
        scores: { problem: 8, product: 8, impact: 8, clarity: 9 },
        comment:
          "Realistic technical architecture with sensible human-in-the-loop checkpoints.",
      },
    ],
    initialComments: [
      {
        id: "c1",
        author: "Judge B (External PM)",
        timestamp: "Feb 4 · 2:14 PM ET",
        body: "Strong finalist candidate — loved how they scoped v1 to one workflow instead of boiling the ocean.",
      },
      {
        id: "c2",
        author: "Judge C (Alumni Eng Lead)",
        timestamp: "Feb 4 · 3:02 PM ET",
        body: "Agreed. Their rollout metrics are concrete; let's ask how they handle edge-case approvals in Round 2.",
      },
    ],
  },
  round2: {
    label: "Round 2 · Live Finals (Team 02)",
    submissionTitle: "Team 02 — Working Prototype Repo + 3-Min Demo Video",
    artifactNote: "Private GitHub repo + walkthrough video verified by organizers.",
    criteria: [
      {
        id: "execution",
        label: "Working Prototype Execution",
        weight: 35,
        description: "End-to-end reliability and polish of the live build.",
      },
      {
        id: "ai_use",
        label: "Effective AI & Tooling Use",
        weight: 25,
        description: "Thoughtful use of Devin and AI workflows in the solution.",
      },
      {
        id: "value",
        label: "Business Viability",
        weight: 20,
        description: "Clear path to customer adoption and measurable impact.",
      },
      {
        id: "demo",
        label: "Live Demo & Q&A",
        weight: 20,
        description: "Storytelling, handling of judge Q&A, and clarity.",
      },
    ],
    peers: [
      {
        judge: "Judge B (External PM)",
        scores: { execution: 9, ai_use: 9, value: 9, demo: 10 },
        comment:
          "Cleanest live demo of the morning—handled the compliance constraint cleanly during Q&A.",
      },
      {
        judge: "Judge C (Alumni Eng Lead)",
        scores: { execution: 9, ai_use: 9, value: 8, demo: 9 },
        comment: "Solid repo structure and reproducible local walkthrough.",
      },
    ],
    initialComments: [
      {
        id: "f1",
        author: "Judge B (External PM)",
        timestamp: "Feb 19 · 11:05 AM ET",
        body: "Top contender for 1st place—live prototype worked smoothly with zero mock-data handwaving.",
      },
    ],
  },
};

export function computeWeightedScore(
  criteria: Pick<RubricCriterion, "id" | "weight">[],
  scores: Record<string, number>
): number {
  const weightedPoints = criteria.reduce(
    (sum, c) => sum + (scores[c.id] ?? 0) * c.weight,
    0
  );
  return Math.round(weightedPoints / 10) / 10;
}

export function DemoJudgingTab() {
  const [round, setRound] = useState<JudgingRound>("round1");
  const [scoresByRound, setScoresByRound] = useState<Record<JudgingRound, Record<string, number>>>({
    round1: { problem: 8, product: 9, impact: 8, clarity: 9 },
    round2: { execution: 9, ai_use: 9, value: 8, demo: 9 },
  });
  const [notesByRound, setNotesByRound] = useState<Record<JudgingRound, string>>({
    round1: "",
    round2: "",
  });
  const [submittedByRound, setSubmittedByRound] = useState<Record<JudgingRound, boolean>>({
    round1: false,
    round2: false,
  });
  const [commentsByRound, setCommentsByRound] = useState<Record<JudgingRound, DemoComment[]>>({
    round1: ROUND_CONFIG.round1.initialComments,
    round2: ROUND_CONFIG.round2.initialComments,
  });
  const [draftCommentByRound, setDraftCommentByRound] = useState<Record<JudgingRound, string>>({
    round1: "",
    round2: "",
  });

  const config = ROUND_CONFIG[round];
  const myScores = scoresByRound[round];
  const isSubmitted = submittedByRound[round];
  const myWeighted = computeWeightedScore(config.criteria, myScores);

  const peerTotals = config.peers.map((peer) => ({
    ...peer,
    total: computeWeightedScore(config.criteria, peer.scores),
  }));
  const allTotals = [myWeighted, ...peerTotals.map((p) => p.total)];
  const panelAverage =
    Math.round((allTotals.reduce((a, b) => a + b, 0) / allTotals.length) * 10) / 10;

  function handleScoreChange(criterionId: string, value: number) {
    if (isSubmitted) return;
    setScoresByRound((prev) => ({
      ...prev,
      [round]: { ...prev[round], [criterionId]: value },
    }));
  }

  function handleSubmitRubric(event: React.FormEvent) {
    event.preventDefault();
    setSubmittedByRound((prev) => ({ ...prev, [round]: true }));
  }

  function handleResetDemo() {
    setSubmittedByRound((prev) => ({ ...prev, [round]: false }));
  }

  function handleAddComment(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = draftCommentByRound[round].trim();
    if (!trimmed) return;
    setCommentsByRound((prev) => ({
      ...prev,
      [round]: [
        ...prev[round],
        {
          id: `local-${Date.now()}`,
          author: "You (Demo Judge A)",
          timestamp: "Just now (preview only)",
          body: trimmed,
        },
      ],
    }));
    setDraftCommentByRound((prev) => ({ ...prev, [round]: "" }));
  }

  return (
    <section aria-label="Judge scoring and collaboration preview" className="mt-8 space-y-6">
      {/* Round selector */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-surface-border bg-white p-6 shadow-card lg:flex-row lg:items-center">
        <div>
          <h2 className="font-display text-lg font-bold text-ross-navy">
            Independent-First Judge Scoring &amp; Deliberation
          </h2>
          <p className="mt-1 text-xs text-ink-muted">
            Submit your own rubric scores first to prevent anchoring bias—peer judge scores and the
            collaborative comment thread unlock automatically once your rubric is submitted.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(["round1", "round2"] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setRound(key)}
              className={`inline-flex min-h-[44px] items-center rounded-md border px-3.5 text-xs font-semibold transition-colors ${
                round === key
                  ? "border-ross-navy bg-ross-navy text-white"
                  : "border-surface-border bg-white text-ross-navy hover:bg-surface-muted"
              }`}
            >
              {ROUND_CONFIG[key].label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Left: Judge's own rubric form */}
        <form
          onSubmit={handleSubmitRubric}
          className="rounded-xl border border-surface-border bg-white p-6 shadow-card"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ross-maize-dark">
                Your Rubric · Judge A (Synthetic)
              </p>
              <h3 className="mt-1 font-display text-base font-bold text-ross-navy">
                {config.submissionTitle}
              </h3>
              <p className="mt-1 text-xs text-ink-muted">{config.artifactNote}</p>
            </div>
            <span className="rounded-md bg-ross-maize-tint px-3 py-1 font-mono text-sm font-bold tabular-nums text-ross-navy">
              {myWeighted.toFixed(1)} / 10
            </span>
          </div>

          <div className="mt-5 space-y-4">
            {config.criteria.map((criterion) => {
              const score = myScores[criterion.id] ?? 8;
              return (
                <div
                  key={criterion.id}
                  className="rounded-lg border border-surface-border bg-surface-muted p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`rubric-${round}-${criterion.id}`}
                      className="text-xs font-bold text-ross-navy"
                    >
                      {criterion.label}{" "}
                      <span className="font-normal text-ink-muted">({criterion.weight}%)</span>
                    </label>
                    <span className="font-mono text-xs font-bold tabular-nums text-ross-navy">
                      {score} / 10
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-ink-muted">{criterion.description}</p>
                  <input
                    id={`rubric-${round}-${criterion.id}`}
                    type="range"
                    min={1}
                    max={10}
                    step={1}
                    disabled={isSubmitted}
                    value={score}
                    onChange={(e) => handleScoreChange(criterion.id, Number(e.target.value))}
                    className="mt-2.5 w-full accent-ross-navy disabled:opacity-60"
                  />
                </div>
              );
            })}
          </div>

          <div className="mt-4">
            <label
              htmlFor={`judge-notes-${round}`}
              className="block text-xs font-bold text-ross-navy"
            >
              Your written rationale (optional in demo)
            </label>
            <textarea
              id={`judge-notes-${round}`}
              rows={2}
              disabled={isSubmitted}
              value={notesByRound[round]}
              onChange={(e) =>
                setNotesByRound((prev) => ({ ...prev, [round]: e.target.value }))
              }
              placeholder="Summarize key strengths or follow-up questions..."
              className="mt-1.5 w-full rounded-md border border-surface-border bg-white px-3 py-2 text-xs text-ink placeholder:text-ink-muted disabled:bg-surface-muted"
            />
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            {!isSubmitted ? (
              <button
                type="submit"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-ross-navy px-4 text-sm font-semibold text-white transition-colors hover:bg-ross-navy-soft"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Submit My Rubric Scores
              </button>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Submitted — Peer panel unlocked
                </span>
                <button
                  type="button"
                  onClick={handleResetDemo}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-surface-border px-3 text-xs font-semibold text-ross-navy hover:bg-surface-muted"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset preview
                </button>
              </>
            )}
          </div>
        </form>

        {/* Right: Peer scores & collaborative comments (LOCKED until submitted) */}
        <div className="rounded-xl border border-surface-border bg-white p-6 shadow-card">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-ross-navy">
              <MessageSquare className="h-5 w-5" aria-hidden="true" />
              <h3 className="font-display text-base font-bold">
                Peer Judge Scores &amp; Collaboration
              </h3>
            </div>
            {isSubmitted && (
              <span className="rounded-md bg-emerald-50 px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-emerald-800">
                Panel Avg: {panelAverage.toFixed(1)} / 10
              </span>
            )}
          </div>

          {!isSubmitted ? (
            <div className="mt-6 flex flex-col items-center justify-center rounded-lg border border-dashed border-surface-border bg-surface-muted px-6 py-12 text-center">
              <Lock className="h-8 w-8 text-ross-navy" aria-hidden="true" />
              <p className="mt-3 font-display text-sm font-bold text-ross-navy">
                Peer scores &amp; comments are hidden until you submit
              </p>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-ink-muted">
                To keep scoring independent and prevent anchoring bias, other judges&apos; rubric
                scores and deliberation notes unlock automatically once you submit your own scores
                across all criteria.
              </p>
            </div>
          ) : (
            <div className="mt-5 space-y-5">
              {/* Peer judge breakdown */}
              <div className="space-y-3">
                {peerTotals.map((peer) => (
                  <div
                    key={peer.judge}
                    className="rounded-lg border border-surface-border bg-surface-muted p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-ross-navy">{peer.judge}</p>
                      <span className="font-mono text-xs font-bold tabular-nums text-ross-navy">
                        {peer.total.toFixed(1)} / 10
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{peer.comment}</p>
                  </div>
                ))}
              </div>

              {/* Collaborative deliberation thread */}
              <div className="border-t border-surface-border pt-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                  Judge Deliberation Thread (Judge-Only)
                </h4>
                <ul className="mt-3 space-y-2.5">
                  {commentsByRound[round].map((item) => (
                    <li
                      key={item.id}
                      className="rounded-lg border border-surface-border bg-white p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-ross-navy">{item.author}</span>
                        <span className="font-mono text-[11px] text-ink-muted">
                          {item.timestamp}
                        </span>
                      </div>
                      <p className="mt-1 leading-relaxed text-ink">{item.body}</p>
                    </li>
                  ))}
                </ul>

                <form onSubmit={handleAddComment} className="mt-3 flex gap-2">
                  <input
                    type="text"
                    value={draftCommentByRound[round]}
                    onChange={(e) =>
                      setDraftCommentByRound((prev) => ({ ...prev, [round]: e.target.value }))
                    }
                    placeholder="Add a collaborative note (preview only, not saved)..."
                    aria-label="Add a judge deliberation comment"
                    className="min-h-[44px] flex-1 rounded-md border border-surface-border px-3 text-xs text-ink placeholder:text-ink-muted"
                  />
                  <button
                    type="submit"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md bg-ross-navy px-3.5 text-xs font-semibold text-white hover:bg-ross-navy-soft"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    Post
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
