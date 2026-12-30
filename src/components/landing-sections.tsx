import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Code2,
  ExternalLink,
  Play,
  ShieldCheck,
  Trophy,
  Users,
} from "lucide-react";
import type { EventContent, getPublicRegistrationStatus } from "@/lib/content/public-content";
import { isLogoSource, isWebUrl } from "@/lib/content/links";
import { sponsorTierLabels } from "@/lib/content/labels";

interface LandingSectionsProps extends EventContent {
  registrationStatus: ReturnType<typeof getPublicRegistrationStatus>;
  signedIn: boolean;
}

export function LandingSections({
  event,
  milestones,
  sponsors,
  faqs,
  announcements,
  registrationStatus,
  signedIn,
}: LandingSectionsProps) {
  const registrationEnabled = registrationStatus === "open";

  return (
    <main id="main-content">
      {/* Hero — Serial Position (essentials first) & Von Restorff (one dominant CTA) */}
      <section className="relative overflow-hidden bg-ross-navy text-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold uppercase tracking-wider">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-ross-maize">
                <span>{event.termLabel}</span>
                <span aria-hidden="true">·</span>
                <span>Ross School of Business</span>
              </span>
              {!signedIn && !registrationEnabled && (
                <span className="inline-flex items-center rounded-full border border-white/15 bg-white/5 px-3 py-1 text-slate-200">
                  {registrationStatus === "closed" ? "Registration closed" : "Registration opens soon"}
                </span>
              )}
            </div>

            <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.08] tracking-[-0.03em] text-white sm:text-5xl lg:text-6xl">
              {event.tagline}
            </h1>

            <p className="mt-3.5 font-display text-lg font-semibold tracking-tight text-slate-100 sm:text-xl">
              {event.name}
            </p>

            <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-200/95 sm:text-lg">
              {event.heroSummary}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              {(signedIn || registrationEnabled) && (
                <Link
                  href={signedIn ? "/dashboard" : "/auth/sign-in"}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-md bg-ross-maize px-6 text-sm font-bold text-ross-navy transition-colors hover:bg-amber-300"
                >
                  <span>{signedIn ? "Go to my dashboard" : "Register for the competition"}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
              {event.maizepagesUrl && isWebUrl(event.maizepagesUrl) ? (
                <a
                  href={event.maizepagesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex min-h-[48px] items-center justify-center rounded-md px-5 text-sm font-semibold transition-colors ${signedIn || registrationEnabled
                    ? "border border-white/25 text-white hover:bg-white/10"
                    : "bg-ross-maize text-ross-navy hover:bg-amber-300"}`}
                >
                  Info session on MaizePages
                </a>
              ) : (
                <a
                  href="#timeline"
                  className={`inline-flex min-h-[48px] items-center justify-center rounded-md px-5 text-sm font-semibold transition-colors ${signedIn || registrationEnabled
                    ? "border border-white/25 text-white hover:bg-white/10"
                    : "bg-ross-maize text-ross-navy hover:bg-amber-300"}`}
                >
                  View confirmed dates
                </a>
              )}
              <Link
                href="/intro-to-devin"
                className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-md border border-white/25 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
              >
                <span>Intro to Devin</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              {signedIn && (
                <Link
                  href="/dashboard"
                  className="inline-flex min-h-[48px] items-center justify-center rounded-md border border-white/25 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                >
                  Find teammates
                </Link>
              )}
            </div>

            <p className="mt-5 text-xs font-medium text-slate-300">
              Open to Ross MBA and one-year master&apos;s students · Teams of four · No coding
              background required
            </p>
          </div>
        </div>
      </section>

      {/* Unified highlights bar — Law of Uniform Connectedness & Prägnanz */}
      <section className="border-b border-surface-border bg-surface-muted">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid divide-y divide-surface-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="flex items-start gap-3.5 py-6 sm:pr-6">
              <Users className="mt-0.5 h-5 w-5 shrink-0 text-ross-navy" aria-hidden="true" />
              <div>
                <p className="font-display text-sm font-bold text-ross-navy">Teams of Four</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Form a 4-person team. Teams with one-year master&apos;s students must include at
                  least two MBAs.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 py-6 sm:px-6">
              <Code2 className="mt-0.5 h-5 w-5 shrink-0 text-ross-navy" aria-hidden="true" />
              <div>
                <p className="font-display text-sm font-bold text-ross-navy">AI-Built Prototypes</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Direct AI coding agents like Devin to turn product specs into working software—no
                  prior engineering experience required.
                </p>
                <Link
                  href="/intro-to-devin"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-ross-navy underline decoration-ross-maize decoration-2 underline-offset-4 hover:text-ross-navy-soft"
                >
                  <span>Start the Intro to Devin tutorial</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="flex items-start gap-3.5 py-6 sm:pl-6">
              <Trophy className="mt-0.5 h-5 w-5 shrink-0 text-ross-navy" aria-hidden="true" />
              <div>
                <p className="font-display text-sm font-bold text-ross-navy">{event.prizeCopy}</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Competition prizes
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {announcements.length > 0 && (
        <section aria-labelledby="public-updates" className="mx-auto max-w-6xl px-4 pt-14 sm:px-6 lg:px-8">
          <h2 id="public-updates" className="text-2xl font-bold tracking-tight text-ross-navy">Public updates</h2>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {announcements.map((announcement) => (
              <article key={announcement.id} className="min-w-0 rounded-lg border border-surface-border border-l-4 border-l-ross-maize p-5 shadow-card">
                <h3 className="break-words font-bold text-ross-navy">{announcement.title}</h3>
                <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-ink-muted">{announcement.body}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* How it works — Miller's Law (3 clear chunks) & Goal-Gradient progression */}
      <section id="overview" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6 sm:py-16 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-wider text-ross-maize-dark">
            How It Works
          </p>
          <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-ross-navy sm:text-3xl">
            From product strategy to a live software demo
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-ink-muted sm:text-base">
            Traditional case competitions stop at recommendations. This competition challenges
            business students to scope a real problem, architect a solution, and build a working
            prototype.
          </p>
        </div>

        <ol className="mt-9 grid gap-5 md:grid-cols-3">
          <li className="rounded-xl bg-surface-muted p-6">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-ross-navy font-mono text-xs font-semibold text-ross-maize">
              01
            </span>
            <h3 className="mt-4 font-display text-base font-bold text-ross-navy">
              Form a Team &amp; Register
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Verify your <code className="font-mono text-xs text-ross-navy">@umich.edu</code>{" "}
              email, declare your degree program, find teammates, and register your four-person
              team before the cutoff.
            </p>
          </li>

          <li className="rounded-xl bg-surface-muted p-6">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-ross-navy font-mono text-xs font-semibold text-ross-maize">
              02
            </span>
            <h3 className="mt-4 font-display text-base font-bold text-ross-navy">
              Round 1: Written Proposal
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              After kickoff and case release, submit an anonymized product white paper covering
              problem insight, solution design, architecture, and your plan to build with Devin.
            </p>
          </li>

          <li className="rounded-xl bg-surface-muted p-6">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-ross-navy font-mono text-xs font-semibold text-ross-maize">
              03
            </span>
            <h3 className="mt-4 font-display text-base font-bold text-ross-navy">
              Round 2: Live Software Demo
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Selected finalists build a working AI-powered prototype and present a live demo to
              judges at Ross.
            </p>
          </li>
        </ol>

        {/* Featured Intro to Devin Video + Interactive Workshop Banner */}
        <div className="mt-12 grid items-center gap-8 rounded-2xl border border-surface-border bg-white p-6 shadow-card lg:grid-cols-12 lg:p-8">
          <div className="lg:col-span-5">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ross-maize-dark">
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>See Devin in Action</span>
            </p>
            <h3 className="mt-2 font-display text-xl font-bold tracking-tight text-ross-navy sm:text-2xl">
              What&apos;s New in Devin · 2027 End-to-End Walkthrough
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
              Watch Cognition&apos;s 5-minute walkthrough to see how teams go from a plain-English
              prompt to a tested web and mobile prototype—no prior coding background required.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link
                href="/intro-to-devin"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-ross-navy px-4 text-sm font-semibold text-white transition-colors hover:bg-ross-navy-soft"
              >
                <span>Open Intro to Devin Guide</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a
                href="https://www.devinworkshop.dev/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-surface-border px-4 text-sm font-semibold text-ross-navy transition-colors hover:border-ross-navy hover:bg-surface-muted"
              >
                <span>Devin Workshop (55 Labs)</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="aspect-video w-full overflow-hidden rounded-xl bg-ross-navy shadow-sm">
              <iframe
                src="https://www.youtube-nocookie.com/embed/SohplxyWQ-Q"
                title="What's New in Devin | End to End Walkthrough for 2027"
                className="h-full w-full border-0"
                loading="lazy"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      </section>

      {/* Confirmed Sponsors & Partners */}
      {sponsors.length > 0 && (
        <section className="border-y border-surface-border bg-surface-muted">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-ross-maize-dark">
                  Confirmed Sponsors &amp; Partners
                </p>
                <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-ross-navy">
                  Supporting the next generation of product builders
                </h2>
              </div>
              <p className="text-xs text-ink-muted">
                Additional sponsor announcements will appear here once finalized.
              </p>
            </div>

            <div className="mt-7 grid gap-5 md:grid-cols-2">
              {sponsors.map((sponsor) => (
                <div
                  key={sponsor.id}
                  className="rounded-xl border border-surface-border bg-white p-6 shadow-card"
                >
                  {sponsor.logoAssetPath && isLogoSource(sponsor.logoAssetPath) && (
                    // eslint-disable-next-line @next/next/no-img-element -- Organizers can supply logos from any HTTP(S) host.
                    <img src={sponsor.logoAssetPath} alt="" loading="lazy" referrerPolicy="no-referrer" className="mb-4 h-12 max-w-full object-contain" />
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <h3 className="font-display text-lg font-bold text-ross-navy">{sponsor.name}</h3>
                    <span className="rounded-full bg-ross-maize-tint px-3 py-1 text-xs font-semibold text-ross-navy">
                      {sponsorTierLabels[sponsor.tier]}
                    </span>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                    {sponsor.recognitionCopy}
                  </p>
                  {sponsor.websiteUrl && isWebUrl(sponsor.websiteUrl) && (
                    <a
                      href={sponsor.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-ross-navy underline decoration-ross-maize decoration-2 underline-offset-4 hover:text-ross-navy-soft"
                    >
                      <span>Visit {sponsor.name} website</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              ))}

              <div className="rounded-xl border border-surface-border/80 bg-white/80 p-6">
                <div className="flex items-center gap-2 text-ross-navy">
                  <ShieldCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <h3 className="font-display text-base font-bold">
                    Proof by Example (&ldquo;Team Zero&rdquo;)
                  </h3>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                  This competition portal itself is built by the Ross Tech Club organizing committee
                  using Devin—demonstrating how business students can direct AI software engineers to
                  ship real products.
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Confirmed Timeline */}
      <section id="timeline" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6 sm:py-16 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-wider text-ross-maize-dark">
            Confirmed Milestones
          </p>
          <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-ross-navy sm:text-3xl">
            {event.termLabel} Schedule
          </h2>
          <p className="mt-2 text-sm text-ink-muted">
            All times in Eastern Time (Ann Arbor · America/Detroit). Additional submission deadlines
            and office hours will be posted once confirmed by the organizing committee.
          </p>
        </div>

        {milestones.length === 0 ? (
          <p className="mt-6 text-sm text-ink-muted">No published milestones yet.</p>
        ) : (
          <ol className="mt-7 divide-y divide-surface-border rounded-xl border border-surface-border bg-white shadow-card">
            {milestones.map((milestone) => (
              <li
                key={milestone.id}
                className="flex flex-col gap-2.5 p-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  <Calendar
                    className="mt-0.5 h-5 w-5 shrink-0 text-ross-navy"
                    aria-hidden="true"
                  />
                  <div>
                    <h3 className="font-display text-base font-bold text-ross-navy">
                      {milestone.title}
                    </h3>
                    {milestone.location && (
                      <p className="mt-0.5 text-sm text-ink-muted">{milestone.location}</p>
                    )}
                    {milestone.externalUrl && isWebUrl(milestone.externalUrl) && (
                      <a href={milestone.externalUrl} className="mt-2 inline-block text-sm font-semibold text-ross-navy underline underline-offset-4">
                        Event details: {milestone.title}
                      </a>
                    )}
                  </div>
                </div>
                <div className="flex items-center pl-8 sm:pl-0">
                  <span className="rounded-md bg-surface-muted px-3 py-1.5 font-mono text-xs font-semibold tabular-nums text-ross-navy">
                    {milestone.displayLabel}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        )}

        <div className="mt-4 flex items-start gap-2 text-xs text-ink-muted">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ross-navy" aria-hidden="true" />
          <p>
            MaizePages is the official RSVP channel for the info session, kickoff, and finals.
            Competition team registration is managed separately on this platform once open.
          </p>
        </div>
      </section>

      {/* FAQ — Fitts's Law (>=48px tap targets) */}
      <section id="faq" className="scroll-mt-20 border-t border-surface-border bg-surface-muted">
        <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 sm:py-16 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-wider text-ross-maize-dark">FAQ</p>
          <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-ross-navy sm:text-3xl">
            Frequently asked questions
          </h2>

          <div className="mt-7 space-y-2.5">
            {faqs.length === 0 && <p className="text-sm text-ink-muted">No published questions yet.</p>}
            {faqs.map((item) => (
              <details
                key={item.id}
                className="group rounded-lg border border-surface-border bg-white shadow-card"
              >
                <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-3.5 text-sm font-bold text-ross-navy sm:text-base [&::-webkit-details-marker]:hidden">
                  <span>{item.question}</span>
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-surface-muted text-base font-medium text-ross-navy transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <p className="whitespace-pre-line border-t border-surface-border/70 px-5 pb-4 pt-3 text-sm leading-relaxed text-ink-muted">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Closing action band — Peak-End Rule (clear takeaway & next step) */}
      <section className="border-t border-surface-border bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-12 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="max-w-xl">
            <h2 className="font-display text-xl font-bold tracking-tight text-ross-navy sm:text-2xl">
              {registrationEnabled
                ? "Ready to build with your team?"
                : `Get ready for ${event.termLabel}`}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
              {registrationEnabled
                ? "Sign in with your @umich.edu email to declare your degree program and register your four-person team."
                : "Check the schedule for confirmed events and registration updates."}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {signedIn || registrationEnabled ? (
              <Link
                href={signedIn ? "/dashboard" : "/auth/sign-in"}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-md bg-ross-navy px-5 text-sm font-semibold text-white transition-colors hover:bg-ross-navy-soft"
              >
                <span>{signedIn ? "My dashboard" : "Register / Sign in"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <a
                href="#timeline"
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-md bg-ross-navy px-5 text-sm font-semibold text-white transition-colors hover:bg-ross-navy-soft"
              >
                <span>Review confirmed schedule</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
