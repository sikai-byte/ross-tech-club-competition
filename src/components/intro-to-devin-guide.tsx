import { ExternalLink } from "lucide-react";

const STEPS = [
  {
    title: "Connect your repository",
    detail: "Link your team's GitHub repo to Devin so it can open pull requests.",
  },
  {
    title: "Plan in Ask Mode",
    detail: "Describe your user and their workflow, and agree on a plan before any code is written.",
  },
  {
    title: "Build in Agent Mode",
    detail: "Say what to build, how to build it, and what result proves it works.",
  },
];

export function IntroToDevinGuide() {
  return (
    <main id="main-content" className="mx-auto max-w-3xl px-4 py-14 sm:px-6 sm:py-16 lg:px-8">
      <h1 className="font-display text-3xl font-extrabold tracking-tight text-ross-navy sm:text-4xl">
        Intro to Devin
      </h1>
      <p className="mt-3 text-base leading-relaxed text-ink-muted">
        Devin is an AI software engineer you direct in plain English. No coding background required.
      </p>

      <div className="mt-8 aspect-video w-full overflow-hidden rounded-xl bg-ross-navy shadow-card">
        <iframe
          src="https://www.youtube-nocookie.com/embed/SohplxyWQ-Q"
          title="What's New in Devin · 2027 End-to-End Walkthrough"
          className="h-full w-full border-0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
      <p className="mt-3 text-sm text-ink-muted">
        Cognition&apos;s end-to-end walkthrough (5:46).
      </p>

      <h2 className="mt-12 font-display text-xl font-bold tracking-tight text-ross-navy">
        Get started
      </h2>
      <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-ink-muted marker:font-bold marker:text-ross-navy">
        {STEPS.map((step) => (
          <li key={step.title}>
            <span className="font-semibold text-ross-navy">{step.title}.</span> {step.detail}
          </li>
        ))}
      </ol>

      <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3">
        <a
          href="https://www.devinworkshop.dev/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[48px] items-center gap-2 rounded-md bg-ross-navy px-5 text-sm font-semibold text-white transition-colors hover:bg-ross-navy-soft"
        >
          <span>Devin Workshop (55 Labs)</span>
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </a>
        <a
          href="https://docs.devin.ai/get-started/first-run"
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm font-semibold text-ross-navy underline decoration-ross-maize decoration-2 underline-offset-4"
        >
          Official Devin Docs
        </a>
      </div>
    </main>
  );
}
