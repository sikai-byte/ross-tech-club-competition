"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Code2,
  ExternalLink,
  Layers,
  MessageSquare,
  Play,
  Sparkles,
  Terminal,
  Wrench,
} from "lucide-react";

interface VideoEpisode {
  id: string;
  number: string;
  title: string;
  duration: string;
  youtubeId: string;
  summary: string;
  takeaways: string[];
}

interface PromptTemplate {
  id: string;
  label: string;
  mode: "Ask Mode" | "Agent Mode";
  whenToUse: string;
  prompt: string;
}

interface ComparisonExample {
  id: string;
  label: string;
  vague: string;
  vagueWhy: string;
  specific: string;
  specificWhy: string;
}

const COGNITION_VIDEOS: [VideoEpisode, ...VideoEpisode[]] = [
  {
    id: "whats-new-2027",
    number: "01",
    title: "What's New in Devin · 2027 End-to-End Walkthrough",
    duration: "5:46",
    youtubeId: "SohplxyWQ-Q",
    summary:
      "Cognition's 2027 end-to-end tour: build an app from scratch with Fusion, test it live in the Computer tab, run Devin Bots and Devin Review with Auto-Fix, and use Voice, Memory, and Devin Security.",
    takeaways: [
      "Pick Ask Mode to explore or Agent Mode with Fusion to plan and build on a cloud VM.",
      "Inspect live edits, test your running app in the Computer tab, and auto-fix findings in Devin Review.",
      "Use Devin Bots, Memory, and parallel sessions to scale from a web MVP to multi-platform builds.",
    ],
  },
  {
    id: "setup-first-session",
    number: "02",
    title: "Setup & Creating Your First Session",
    duration: "2:41",
    youtubeId: "sVwnZp4Z0HQ",
    summary:
      "Connect Devin to GitHub, add your team's repository in Environment settings, launch your first prompt, follow the live work log, and review Devin's pull request.",
    takeaways: [
      "Connect GitHub once under Settings -> Integrations.",
      "Add your repository under Settings -> Environment -> Blueprints (or ask Devin to configure it in chat).",
      "Describe the user problem clearly—Devin writes the code, tests it, and opens a pull request with a summary.",
    ],
  },
  {
    id: "testing-computer-use-review",
    number: "03",
    title: "Testing, Computer Use & Devin Review",
    duration: "Walkthrough",
    youtubeId: "zijIGxFcwmw",
    summary:
      "See how Devin boots a full Linux desktop and browser to click through your running app, capture screenshots and video recordings, and organize code changes in Devin Review.",
    takeaways: [
      "Click 'Test this app' after a pull request to have Devin run end-to-end UI checks in a real browser.",
      "Watch the recorded walkthrough or take over the live desktop yourself to inspect your prototype.",
      "Use Devin Review to understand large PR diffs with clear, structured explanations.",
    ],
  },
  {
    id: "playbooks-schedules",
    number: "04",
    title: "Playbooks & Scheduled Sessions",
    duration: "2:12",
    youtubeId: "J6-TeGod1_8",
    summary:
      "Turn prompts that work well into shareable Playbooks so every teammate can trigger the exact same reliable workflow with a single exclamation-point command.",
    takeaways: [
      "Playbooks are reusable, shareable procedures for tasks your team runs repeatedly.",
      "Invoke any saved playbook in chat by typing '!' and selecting it.",
      "Iterate on playbooks live whenever you notice a step Devin should repeat next time.",
    ],
  },
  {
    id: "introducing-devin",
    number: "05",
    title: "Introducing Devin, the First AI Software Engineer",
    duration: "1:50",
    youtubeId: "fjHtjT7GO1c",
    summary:
      "Cognition's original overview showing how Devin plans multi-step engineering work using its own shell, code editor, and browser—reading docs, debugging errors, and deploying a styled app.",
    takeaways: [
      "Devin works inside a sandboxed cloud VM with the same tools a human engineer uses.",
      "When Devin hits an error, it reads logs, adds debugging checks, and fixes the issue itself.",
      "You stay in the loop in real time—steering product decisions while Devin handles implementation.",
    ],
  },
];

const AGENT_TIERS = [
  {
    name: "Lite",
    bestFor: "Simple, well-scoped edits and copy tweaks at the lowest cost.",
  },
  {
    name: "Normal",
    bestFor: "Default everyday balance of capability and speed for most features.",
  },
  {
    name: "Fusion",
    bestFor: "Strong results at lower cost by pairing frontier planning with fast execution.",
  },
  {
    name: "Ultra",
    bestFor: "Hardest architectural or multi-system tasks where maximum capability matters.",
  },
];

const PROMPT_TEMPLATES: [PromptTemplate, ...PromptTemplate[]] = [
  {
    id: "ask-plan",
    label: "1. Plan from Product Spec",
    mode: "Ask Mode",
    whenToUse:
      "Start here before writing code. Turns your Round 1 white paper or feature idea into a scoped, step-by-step plan.",
    prompt: `We are building [product / feature name] for [target user].

Context:
- Core user workflow: [step 1 -> step 2 -> step 3]
- Stack / repo: [e.g., Next.js + TypeScript + Tailwind in this repo]

Before writing any code, please:
1. Propose the simplest data model and page structure for an MVP prototype.
2. Break the build into 3 vertical slices that can each be tested independently.
3. Flag any open product decisions we should confirm first.`,
  },
  {
    id: "agent-slice",
    label: "2. Build a Vertical Slice",
    mode: "Agent Mode",
    whenToUse:
      "Use after approving a plan. Follows Cognition's What / How / Result structure so Devin can verify its own work.",
    prompt: `What:
Build the [feature name] flow so a user can [specific user action] and see [expected outcome].

How:
- Follow the existing layout and styling patterns in [reference file or component].
- Keep data synthetic/local for now (do not require external paid APIs).
- Keep the change scoped to this single workflow.

Result:
- Run lint, typecheck, unit tests, and build until all pass.
- Start the app and verify the happy path plus one error state in the browser.
- Open a pull request with a concise summary of what changed.`,
  },
  {
    id: "qa-polish",
    label: "3. UI Polish & Demo QA",
    mode: "Agent Mode",
    whenToUse:
      "Use before your Round 2 walkthrough video or live finals demo to catch broken flows and layout issues.",
    prompt: `What:
Audit and polish our [page / workflow] for desktop (1280px) and mobile (390px) ahead of our live judge demo.

How:
- Check for clipped text, unclear empty states, broken links, or console errors.
- Make only focused UI/UX fixes—do not rewrite backend logic.

Result:
- Run the test suite and production build.
- Verify the full demo path end-to-end in the browser and share screenshots of the updated screens.`,
  },
];

const COMPARISON_EXAMPLES: [ComparisonExample, ...ComparisonExample[]] = [
  {
    id: "feature-build",
    label: "Building a feature",
    vague: "Build a dashboard for our app and make it useful for users.",
    vagueWhy:
      "Leaves layout, metrics, data source, and verification completely open-ended—Devin has to guess what matters to your case.",
    specific:
      "What: Add a Team Progress view showing 3 KPI cards (completion %, open tasks, next deadline) and a filterable table. How: Reuse the existing card styles in src/components and synthetic JSON fixtures. Result: Pass npm test + npm run build and confirm filtering works in the browser with zero console errors.",
    specificWhy:
      "States the exact deliverable (What), reuses existing patterns with clear boundaries (How), and defines objective checks (Result).",
  },
  {
    id: "ui-polish",
    label: "Improving design",
    vague: "Make the homepage look better and more modern.",
    vagueWhy:
      "Per Cognition's guidelines, Devin builds best from concrete specs or references rather than inventing aesthetics from scratch.",
    specific:
      "What: Tighten hero spacing and make the primary CTA button stand out on the landing page. How: Keep our navy (#00274C) and maize (#FFCB05) palette, increase button height to >=48px, and limit the hero to one primary CTA plus one secondary link. Result: Verify desktop and 390px mobile views with no horizontal overflow.",
    specificWhy:
      "Gives opinionated design rules, exact color/sizing constraints, and clear responsive acceptance criteria.",
  },
];

const KICKOFF_CHECKLIST = [
  {
    id: "connect-github",
    title: "Connect GitHub & select your team repository",
    detail:
      "Link your team's private GitHub repo under Settings -> Integrations and Environment so Devin can open pull requests.",
  },
  {
    id: "run-ask-mode",
    title: "Run a 5-minute Ask Mode planning session",
    detail:
      "Paste your Round 1 user flow into Ask Mode to agree on a 3-slice MVP architecture before writing code.",
  },
  {
    id: "first-agent-pr",
    title: "Ship your first Agent Mode pull request",
    detail:
      "Send one focused What / How / Result prompt and watch Devin's live work log from plan to pull request.",
  },
  {
    id: "computer-use-qa",
    title: "Verify your running app with Computer Use",
    detail:
      "Trigger 'Test this app' or inspect the live browser preview so every teammate sees the working software.",
  },
  {
    id: "save-playbook",
    title: "Save a reusable Playbook for your team",
    detail:
      "Capture your team's testing, styling, or bug-fix instructions as a Playbook so all four members ship consistently.",
  },
];

const OFFICIAL_RESOURCES = [
  {
    title: "Devin Workshop · 55 Hands-On Labs",
    description:
      "Interactive browser-based tutorials and demos—from building your first website in 5 minutes to Browser Preview, Ask Devin, and Devin Review.",
    href: "https://www.devinworkshop.dev/",
    cta: "Open devinworkshop.dev",
  },
  {
    title: "Your First Session",
    description: "Ask vs. Agent mode, agent tiers, @-mentions, and going from prompt to pull request.",
    href: "https://docs.devin.ai/get-started/first-run",
    cta: "Read on docs.devin.ai",
  },
  {
    title: "Prompting Advice",
    description: "The What / How / Result framework, task scoping, and how to help Devin verify its own work.",
    href: "https://docs.devin.ai/learn-about-devin/prompting",
    cta: "Read on docs.devin.ai",
  },
  {
    title: "Instructing Devin Effectively",
    description: "Concrete Do's and Don'ts for clear directives, checkpoints, references, and feedback loops.",
    href: "https://docs.devin.ai/essential-guidelines/instructing-devin-effectively",
    cta: "Read on docs.devin.ai",
  },
  {
    title: "Ask Devin",
    description: "Explore codebases and co-write context-rich implementation plans without modifying files.",
    href: "https://docs.devin.ai/work-with-devin/ask-devin",
    cta: "Read on docs.devin.ai",
  },
  {
    title: "Using Playbooks",
    description: "Create and refine reusable prompts that your whole competition team can invoke in one click.",
    href: "https://docs.devin.ai/product-guides/using-playbooks",
    cta: "Read on docs.devin.ai",
  },
];

export function IntroToDevinGuide() {
  const [activeVideoId, setActiveVideoId] = useState<string>(COGNITION_VIDEOS[0].id);
  const [activeTemplateId, setActiveTemplateId] = useState<string>(PROMPT_TEMPLATES[0].id);
  const [activeComparisonId, setActiveComparisonId] = useState<string>(COMPARISON_EXAMPLES[0].id);
  const [showSpecific, setShowSpecific] = useState<boolean>(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});

  const activeVideo =
    COGNITION_VIDEOS.find((v) => v.id === activeVideoId) ?? COGNITION_VIDEOS[0];
  const activeTemplate =
    PROMPT_TEMPLATES.find((t) => t.id === activeTemplateId) ?? PROMPT_TEMPLATES[0];
  const activeComparison =
    COMPARISON_EXAMPLES.find((c) => c.id === activeComparisonId) ?? COMPARISON_EXAMPLES[0];

  const completedCount = KICKOFF_CHECKLIST.filter((step) => checkedSteps[step.id]).length;

  async function handleCopyPrompt(template: PromptTemplate) {
    try {
      await navigator.clipboard.writeText(template.prompt);
      setCopiedId(template.id);
      setTimeout(() => {
        setCopiedId((current) => (current === template.id ? null : current));
      }, 2000);
    } catch {
      setCopiedId(null);
    }
  }

  function toggleStep(stepId: string) {
    setCheckedSteps((prev) => ({ ...prev, [stepId]: !prev[stepId] }));
  }

  function handleTabKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    ids: string[],
    currentIndex: number,
    onSelect: (id: string) => void,
    idPrefix: string,
    orientation: "vertical" | "horizontal"
  ) {
    const nextKey = orientation === "vertical" ? "ArrowDown" : "ArrowRight";
    const prevKey = orientation === "vertical" ? "ArrowUp" : "ArrowLeft";
    let nextIndex: number | null = null;

    if (event.key === nextKey) {
      nextIndex = (currentIndex + 1) % ids.length;
    } else if (event.key === prevKey) {
      nextIndex = (currentIndex - 1 + ids.length) % ids.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = ids.length - 1;
    }

    if (nextIndex === null) return;
    const nextId = ids[nextIndex];
    if (!nextId) return;
    event.preventDefault();
    onSelect(nextId);
    document.getElementById(`${idPrefix}-${nextId}`)?.focus();
  }

  return (
    <main id="main-content">
      {/* Hero */}
      <section className="bg-ross-navy text-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16 lg:px-8">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-ross-maize">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Intro to Devin · Starter Guide</span>
              </span>
              <span className="inline-flex items-center rounded-full border border-white/15 bg-white/5 px-3 py-1 text-slate-200">
                Built on Cognition&apos;s Official Docs &amp; Videos
              </span>
            </div>

            <h1 className="mt-5 font-display text-3xl font-extrabold leading-[1.1] tracking-[-0.03em] text-white sm:text-5xl">
              Direct an AI software engineer—no coding background required
            </h1>

            <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-200/95 sm:text-lg">
              New to Devin? Start here. This mini-tutorial adapts Cognition&apos;s official
              onboarding videos and prompting guides for Ross Tech Club teams turning product specs
              into working software.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href="#videos"
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-md bg-ross-maize px-5 text-sm font-bold text-ross-navy transition-colors hover:bg-amber-300"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>Watch official walkthroughs</span>
              </a>
              <a
                href="https://www.devinworkshop.dev/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-md border border-white/25 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
              >
                <span>Devin Workshop (55 Labs)</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href="https://docs.devin.ai/get-started/first-run"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-md border border-white/25 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/10"
              >
                <span>Official Devin Docs</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Quick navigation strip */}
      <section className="border-b border-surface-border bg-surface-muted">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-3 text-xs font-semibold text-ross-navy sm:px-6 lg:px-8">
          <span className="mr-1 uppercase tracking-wider text-ink-muted">Jump to:</span>
          <a
            href="#videos"
            className="rounded-md bg-white px-3 py-1.5 shadow-sm ring-1 ring-surface-border transition-colors hover:bg-ross-maize-tint"
          >
            1. Official Videos
          </a>
          <a
            href="#modes"
            className="rounded-md bg-white px-3 py-1.5 shadow-sm ring-1 ring-surface-border transition-colors hover:bg-ross-maize-tint"
          >
            2. Ask vs. Agent Mode
          </a>
          <a
            href="#prompting"
            className="rounded-md bg-white px-3 py-1.5 shadow-sm ring-1 ring-surface-border transition-colors hover:bg-ross-maize-tint"
          >
            3. What / How / Result
          </a>
          <a
            href="#checklist"
            className="rounded-md bg-white px-3 py-1.5 shadow-sm ring-1 ring-surface-border transition-colors hover:bg-ross-maize-tint"
          >
            4. Kickoff Checklist
          </a>
          <a
            href="#resources"
            className="rounded-md bg-white px-3 py-1.5 shadow-sm ring-1 ring-surface-border transition-colors hover:bg-ross-maize-tint"
          >
            5. Official Docs
          </a>
        </div>
      </section>

      {/* 1. Official Cognition Video Walkthroughs */}
      <section id="videos" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-wider text-ross-maize-dark">
            01 · Official Cognition Media
          </p>
          <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-ross-navy sm:text-3xl">
            Watch Cognition&apos;s Introduction to Devin series
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted sm:text-base">
            Short 2-minute walkthroughs published by Cognition covering repository setup, your first
            session, browser testing, and reusable team playbooks.
          </p>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          {/* Episode selector */}
          <div
            className="space-y-2.5 lg:col-span-5"
            role="tablist"
            aria-label="Cognition video episodes"
            aria-orientation="vertical"
          >
            {COGNITION_VIDEOS.map((video, index) => {
              const selected = video.id === activeVideo.id;
              return (
                <button
                  key={video.id}
                  id={`video-tab-${video.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls="video-tabpanel"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveVideoId(video.id)}
                  onKeyDown={(e) =>
                    handleTabKeyDown(
                      e,
                      COGNITION_VIDEOS.map((v) => v.id),
                      index,
                      setActiveVideoId,
                      "video-tab",
                      "vertical"
                    )
                  }
                  className={`flex w-full items-start gap-3.5 rounded-xl border p-4 text-left transition-colors ${
                    selected
                      ? "border-ross-navy bg-ross-navy text-white shadow-card"
                      : "border-surface-border bg-white text-ross-navy hover:border-ross-navy/40 hover:bg-surface-muted"
                  }`}
                >
                  <span
                    className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-mono text-xs font-bold ${
                      selected
                        ? "bg-ross-maize text-ross-navy"
                        : "bg-surface-muted text-ross-navy"
                    }`}
                  >
                    {video.number}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold">{video.title}</span>
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
                          selected
                            ? "bg-white/15 text-ross-maize"
                            : "bg-surface-muted text-ink-muted"
                        }`}
                      >
                        {video.duration}
                      </span>
                    </div>
                    <p
                      className={`mt-1.5 line-clamp-2 text-xs leading-relaxed ${
                        selected ? "text-slate-200" : "text-ink-muted"
                      }`}
                    >
                      {video.summary}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active video player & takeaways */}
          <div
            id="video-tabpanel"
            role="tabpanel"
            aria-labelledby={`video-tab-${activeVideo.id}`}
            className="rounded-xl border border-surface-border bg-white p-5 shadow-card lg:col-span-7"
          >
            <div className="aspect-video w-full overflow-hidden rounded-lg bg-ross-navy">
              <iframe
                key={activeVideo.youtubeId}
                src={`https://www.youtube-nocookie.com/embed/${activeVideo.youtubeId}`}
                title={activeVideo.title}
                className="h-full w-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>

            <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-ross-navy">
                  {activeVideo.number} · {activeVideo.title}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">{activeVideo.summary}</p>
              </div>
              <a
                href={`https://www.youtube.com/watch?v=${activeVideo.youtubeId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-md border border-surface-border px-3 text-xs font-semibold text-ross-navy transition-colors hover:bg-surface-muted"
              >
                <span>Open on YouTube</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>

            <div className="mt-4 rounded-lg bg-surface-muted p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-ross-navy">
                Key Takeaways
              </p>
              <ul className="mt-2 space-y-1.5 text-sm text-ink-muted">
                {activeVideo.takeaways.map((point) => (
                  <li key={point} className="flex items-start gap-2">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-ross-navy"
                      aria-hidden="true"
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Ask Mode vs. Agent Mode */}
      <section id="modes" className="scroll-mt-20 border-y border-surface-border bg-surface-muted">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-ross-maize-dark">
              02 · Core Workflow
            </p>
            <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-ross-navy sm:text-3xl">
              Plan in Ask Mode, then build in Agent Mode
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted sm:text-base">
              Cognition recommends starting in <strong>Ask Mode</strong> unless you already have a
              fully scoped spec—then clicking <strong>Send to Devin</strong> to execute the plan in{" "}
              <strong>Agent Mode</strong>.
            </p>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-2">
            <article className="rounded-xl border border-surface-border bg-white p-6 shadow-card">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-ross-navy">
                  <MessageSquare className="h-5 w-5" aria-hidden="true" />
                  <h3 className="font-display text-lg font-bold">Ask Mode</h3>
                </div>
                <span className="rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold text-ross-navy">
                  Read-only · Plan first
                </span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                Lightweight mode for exploring your repository and scoping work with Devin without
                modifying any files.
              </p>
              <ul className="mt-4 space-y-2 text-sm text-ink-muted">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ross-navy" aria-hidden="true" />
                  <span>Ask cited questions about how existing code and data flows work.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ross-navy" aria-hidden="true" />
                  <span>Co-write a context-rich implementation plan from your Round 1 spec.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ross-navy" aria-hidden="true" />
                  <span>Hand off directly to an Agent session once your team agrees on scope.</span>
                </li>
              </ul>
            </article>

            <article className="rounded-xl border border-surface-border bg-white p-6 shadow-card">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-ross-navy">
                  <Terminal className="h-5 w-5" aria-hidden="true" />
                  <h3 className="font-display text-lg font-bold">Agent Mode</h3>
                </div>
                <span className="rounded-full bg-ross-maize-tint px-3 py-1 text-xs font-semibold text-ross-navy">
                  Autonomous VM · Ships PRs
                </span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                Full autonomous mode inside Devin&apos;s own cloud computer with a terminal, code
                editor, and browser.
              </p>
              <ul className="mt-4 space-y-2 text-sm text-ink-muted">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ross-navy" aria-hidden="true" />
                  <span>Implements features, fixes bugs, and runs lint/typecheck/tests end-to-end.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ross-navy" aria-hidden="true" />
                  <span>Opens a live browser preview and tests UI flows via Computer Use.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ross-navy" aria-hidden="true" />
                  <span>Opens reviewable GitHub pull requests with clear change summaries.</span>
                </li>
              </ul>
            </article>
          </div>

          {/* Agent tiers */}
          <div className="mt-6 rounded-xl border border-surface-border bg-white p-5 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-ross-navy">
                <Layers className="h-4 w-4" aria-hidden="true" />
                <h3 className="font-display text-sm font-bold">
                  Choosing an Agent Tier (switchable anytime mid-session)
                </h3>
              </div>
              <span className="text-xs text-ink-muted">From Cognition&apos;s First Session guide</span>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {AGENT_TIERS.map((tier) => (
                <div key={tier.name} className="rounded-lg bg-surface-muted p-3.5">
                  <p className="font-mono text-xs font-bold text-ross-navy">{tier.name}</p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">{tier.bestFor}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Prompting Framework: What / How / Result + Interactive Templates */}
      <section id="prompting" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-wider text-ross-maize-dark">
            03 · Prompting Best Practices
          </p>
          <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-ross-navy sm:text-3xl">
            Structure every prompt with What, How, and Result
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted sm:text-base">
            Think of prompting Devin like briefing a strong software engineer: be opinionated on
            product choices, break large builds into small slices, and tell Devin how to check its
            own work.
          </p>
        </div>

        {/* 3 pillars */}
        <div className="mt-7 grid gap-4 md:grid-cols-3">
          <div className="rounded-xl bg-surface-muted p-5">
            <span className="inline-flex rounded-md bg-ross-navy px-2.5 py-1 font-mono text-xs font-bold text-ross-maize">
              WHAT
            </span>
            <h3 className="mt-3 font-display text-base font-bold text-ross-navy">
              Clear Objective
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
              State the exact feature, user workflow, or bug fix you want—and whether you want a
              plan or working code.
            </p>
          </div>
          <div className="rounded-xl bg-surface-muted p-5">
            <span className="inline-flex rounded-md bg-ross-navy px-2.5 py-1 font-mono text-xs font-bold text-ross-maize">
              HOW
            </span>
            <h3 className="mt-3 font-display text-base font-bold text-ross-navy">
              Context &amp; Constraints
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
              Share files to follow, design references, libraries to use or avoid, and key do&apos;s
              and don&apos;ts so Devin doesn&apos;t guess.
            </p>
          </div>
          <div className="rounded-xl bg-surface-muted p-5">
            <span className="inline-flex rounded-md bg-ross-navy px-2.5 py-1 font-mono text-xs font-bold text-ross-maize">
              RESULT
            </span>
            <h3 className="mt-3 font-display text-base font-bold text-ross-navy">
              Verification Loop
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
              Tell Devin how to confirm success—tests to pass, build checks, API responses, or UI
              screens to inspect in the browser.
            </p>
          </div>
        </div>

        {/* Interactive Good vs. Vague comparison */}
        <div className="mt-8 rounded-xl border border-surface-border bg-white p-6 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-ross-navy">
                Good vs. Vague Prompts
              </h3>
              <p className="mt-0.5 text-xs text-ink-muted">
                Toggle between a vague request and a structured What / How / Result directive.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {COMPARISON_EXAMPLES.map((example) => (
                <button
                  key={example.id}
                  type="button"
                  onClick={() => setActiveComparisonId(example.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    activeComparison.id === example.id
                      ? "bg-ross-navy text-white"
                      : "bg-surface-muted text-ross-navy hover:bg-ross-maize-tint"
                  }`}
                >
                  {example.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowSpecific(false)}
              aria-pressed={!showSpecific}
              className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                !showSpecific
                  ? "border-amber-400 bg-amber-50 text-amber-950"
                  : "border-surface-border bg-white text-ink-muted hover:bg-surface-muted"
              }`}
            >
              Vague prompt (avoid)
            </button>
            <button
              type="button"
              onClick={() => setShowSpecific(true)}
              aria-pressed={showSpecific}
              className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                showSpecific
                  ? "border-emerald-500 bg-emerald-50 text-emerald-950"
                  : "border-surface-border bg-white text-ink-muted hover:bg-surface-muted"
              }`}
            >
              Specific What / How / Result prompt (recommended)
            </button>
          </div>

          <div
            className={`mt-4 rounded-lg border p-4 ${
              showSpecific
                ? "border-emerald-200 bg-emerald-50/50"
                : "border-amber-200 bg-amber-50/50"
            }`}
          >
            <p className="font-mono text-xs leading-relaxed text-ross-navy">
              &ldquo;{showSpecific ? activeComparison.specific : activeComparison.vague}&rdquo;
            </p>
            <p className="mt-2.5 text-xs leading-relaxed text-ink-muted">
              <strong className="text-ross-navy">Why: </strong>
              {showSpecific ? activeComparison.specificWhy : activeComparison.vagueWhy}
            </p>
          </div>
        </div>

        {/* Copy-ready starter templates */}
        <div className="mt-8 rounded-xl border border-surface-border bg-white p-6 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-ross-navy">
              <Code2 className="h-5 w-5" aria-hidden="true" />
              <h3 className="font-display text-base font-bold">
                Copy-Ready Competition Prompt Templates
              </h3>
            </div>
            <div
              className="flex flex-wrap gap-2"
              role="tablist"
              aria-label="Prompt templates"
              aria-orientation="horizontal"
            >
              {PROMPT_TEMPLATES.map((template, index) => {
                const selected = template.id === activeTemplate.id;
                return (
                  <button
                    key={template.id}
                    id={`template-tab-${template.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls="template-tabpanel"
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setActiveTemplateId(template.id)}
                    onKeyDown={(e) =>
                      handleTabKeyDown(
                        e,
                        PROMPT_TEMPLATES.map((t) => t.id),
                        index,
                        setActiveTemplateId,
                        "template-tab",
                        "horizontal"
                      )
                    }
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      selected
                        ? "bg-ross-navy text-white"
                        : "bg-surface-muted text-ross-navy hover:bg-ross-maize-tint"
                    }`}
                  >
                    {template.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            id="template-tabpanel"
            role="tabpanel"
            aria-labelledby={`template-tab-${activeTemplate.id}`}
          >
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
              <p>
                <span className="mr-2 inline-flex rounded bg-ross-maize-tint px-2 py-0.5 font-semibold text-ross-navy">
                  {activeTemplate.mode}
                </span>
                {activeTemplate.whenToUse}
              </p>
              <button
                type="button"
                onClick={() => handleCopyPrompt(activeTemplate)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 text-xs font-semibold text-ross-navy transition-colors hover:bg-surface-muted"
              >
                {copiedId === activeTemplate.id ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy prompt</span>
                  </>
                )}
              </button>
            </div>

            <pre className="mt-3 overflow-x-auto rounded-lg bg-ross-navy p-4 font-mono text-xs leading-relaxed text-slate-100">
              <code>{activeTemplate.prompt}</code>
            </pre>
          </div>
        </div>

        {/* 4 habits */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-surface-border bg-white p-4 shadow-card">
            <p className="font-display text-sm font-bold text-ross-navy">
              Split into 1–3 hour slices
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              Start a fresh session per feature slice instead of cramming an entire app into one
              long thread.
            </p>
          </div>
          <div className="rounded-xl border border-surface-border bg-white p-4 shadow-card">
            <p className="font-display text-sm font-bold text-ross-navy">
              Make product calls upfront
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              Specify user flows, edge cases, and trade-offs explicitly—nothing is &ldquo;too
              obvious&rdquo; to include.
            </p>
          </div>
          <div className="rounded-xl border border-surface-border bg-white p-4 shadow-card">
            <p className="font-display text-sm font-bold text-ross-navy">
              Link docs &amp; reference files
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              Paste API docs, mockups, or existing component filenames so Devin matches your
              patterns on the first try.
            </p>
          </div>
          <div className="rounded-xl border border-surface-border bg-white p-4 shadow-card">
            <p className="font-display text-sm font-bold text-ross-navy">
              Redirect early in chat
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              Watch the work log—if Devin heads down the wrong path, message it mid-session to
              steer before it finishes.
            </p>
          </div>
        </div>
      </section>

      {/* 4. Interactive Kickoff Checklist */}
      <section
        id="checklist"
        className="scroll-mt-20 border-y border-surface-border bg-surface-muted"
      >
        <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ross-maize-dark">
                04 · Kickoff Quickstart
              </p>
              <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-ross-navy sm:text-3xl">
                Your first 30 minutes with Devin
              </h2>
              <p className="mt-2 text-sm text-ink-muted">
                Check off each milestone with your team during kickoff (Fri Jan 22 · 3:00 PM ET).
              </p>
            </div>
            <span className="rounded-full bg-ross-navy px-3.5 py-1.5 font-mono text-xs font-semibold text-ross-maize">
              {completedCount} of {KICKOFF_CHECKLIST.length} completed
            </span>
          </div>

          <ol className="mt-6 space-y-2.5">
            {KICKOFF_CHECKLIST.map((step, index) => {
              const checked = Boolean(checkedSteps[step.id]);
              return (
                <li key={step.id}>
                  <button
                    type="button"
                    onClick={() => toggleStep(step.id)}
                    aria-pressed={checked}
                    className={`flex w-full items-start gap-3.5 rounded-xl border p-4 text-left transition-colors ${
                      checked
                        ? "border-emerald-300 bg-emerald-50/70"
                        : "border-surface-border bg-white hover:border-ross-navy/40"
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-bold ${
                        checked
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-surface-border bg-surface-muted text-ross-navy"
                      }`}
                    >
                      {checked ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : index + 1}
                    </span>
                    <div>
                      <p
                        className={`font-display text-sm font-bold ${
                          checked ? "text-emerald-950 line-through" : "text-ross-navy"
                        }`}
                      >
                        {step.title}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-ink-muted">{step.detail}</p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* 5. Official Cognition Resources & Customization note */}
      <section id="resources" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-ross-maize-dark">
              05 · Go Deeper
            </p>
            <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-ross-navy sm:text-3xl">
              Official Cognition documentation
            </h2>
            <p className="mt-2 text-sm text-ink-muted">
              This starter page is adapted from Cognition&apos;s official Devin docs and YouTube
              series—ready for the Ross Tech Club committee to customize with kickoff slides and
              starter repos.
            </p>
          </div>
          <Link
            href="/demo"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-ross-navy px-4 text-sm font-semibold text-white transition-colors hover:bg-ross-navy-soft"
          >
            <span>Explore Platform Demo</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {OFFICIAL_RESOURCES.map((resource) => (
            <a
              key={resource.href}
              href={resource.href}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col justify-between rounded-xl border border-surface-border bg-white p-5 shadow-card transition-colors hover:border-ross-navy"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-ross-navy">
                  <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <ExternalLink
                    className="h-3.5 w-3.5 text-ink-muted transition-colors group-hover:text-ross-navy"
                    aria-hidden="true"
                  />
                </div>
                <h3 className="mt-3 font-display text-base font-bold text-ross-navy">
                  {resource.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                  {resource.description}
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-ross-navy underline decoration-ross-maize decoration-2 underline-offset-4">
                {resource.cta}
              </span>
            </a>
          ))}

          <div className="flex flex-col justify-between rounded-xl border border-dashed border-ross-navy/30 bg-ross-maize-tint/50 p-5">
            <div>
              <div className="flex items-center gap-2 text-ross-navy">
                <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="text-xs font-bold uppercase tracking-wider">
                  Ross Tech Club Customization
                </span>
              </div>
              <h3 className="mt-3 font-display text-base font-bold text-ross-navy">
                Built to evolve for Kickoff
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                As kickoff approaches, organizers can layer in Ross-specific office hours, workshop
                recordings, starter templates, and competition rules right alongside Cognition&apos;s
                base guides.
              </p>
            </div>
            <Link
              href="/#timeline"
              className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-ross-navy underline decoration-ross-maize decoration-2 underline-offset-4"
            >
              View competition schedule
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
