import Link from "next/link";
import { Calendar, CheckCircle2, Code2, ShieldCheck, Trophy, Users } from "lucide-react";
import type { EventContent } from "@/lib/content/public-content";
import { isLogoSource, isWebUrl } from "@/lib/content/links";
import { sponsorTierLabels } from "@/lib/content/labels";

interface LandingSectionsProps extends EventContent {
  registrationEnabled: boolean;
  signedIn: boolean;
}

export function LandingSections({
  event,
  milestones,
  sponsors,
  faqs,
  announcements,
  registrationEnabled,
  signedIn,
}: LandingSectionsProps) {
  return (
    <main id="main-content">
      {/* Hero */}
      <section className="relative overflow-hidden bg-ross-navy text-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-ross-maize">
              <span>{event.termLabel}</span>
              <span aria-hidden="true">·</span>
              <span>Ross School of Business</span>
            </div>

            <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
              {event.tagline}
            </h1>

            <p className="mt-4 text-lg font-medium text-slate-100 sm:text-xl">
              {event.name}
            </p>

            <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-200 sm:text-lg">
              {event.heroSummary}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              {signedIn || registrationEnabled ? (
                <Link
                  href={signedIn ? "/dashboard" : "/auth/sign-in"}
                  className="inline-flex items-center justify-center rounded-md bg-ross-maize px-5 py-3 text-sm font-bold text-ross-navy transition-colors hover:bg-amber-300"
                >
                  {signedIn ? "Go to my dashboard" : "Register for the competition"}
                </Link>
              ) : (
                <span className="inline-flex items-center gap-2 rounded-md bg-ross-maize px-5 py-3 text-sm font-bold text-ross-navy">
                  Registration opens soon
                </span>
              )}

              {event.maizepagesUrl && isWebUrl(event.maizepagesUrl) ? (
                <a
                  href={event.maizepagesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center rounded-md border border-white/30 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                >
                  Info session on MaizePages
                </a>
              ) : (
                <a
                  href="#timeline"
                  className="inline-flex items-center justify-center rounded-md border border-white/30 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                >
                  View confirmed dates
                </a>
              )}
              {signedIn && (
                <Link
                  href="/dashboard"
                  className="inline-flex items-center justify-center rounded-md border border-white/30 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                >
                  Find teammates
                </Link>
              )}
            </div>

            <p className="mt-5 text-xs text-slate-300">
              Open to Ross MBA and one-year master&apos;s students · Teams of four · No coding
              background required
            </p>
          </div>
        </div>
      </section>

      {/* Key highlights strip */}
      <section className="border-b border-surface-border bg-surface-muted">
        <div className="mx-auto grid max-w-6xl gap-4 px-4 py-8 sm:grid-cols-3 sm:px-6 lg:px-8">
          <div className="flex items-start gap-3 rounded-lg border border-surface-border bg-white p-4 shadow-card">
            <Users className="mt-0.5 h-5 w-5 shrink-0 text-ross-navy" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold text-ross-navy">Teams of Four</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                Form a 4-person team. Teams with one-year master&apos;s students must include at
                least two MBAs.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-lg border border-surface-border bg-white p-4 shadow-card">
            <Code2 className="mt-0.5 h-5 w-5 shrink-0 text-ross-navy" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold text-ross-navy">AI-Built Prototypes</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                Direct AI coding agents like Devin to turn product specs into working software—no
                prior engineering experience required.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-lg border border-surface-border bg-white p-4 shadow-card">
            <Trophy className="mt-0.5 h-5 w-5 shrink-0 text-ross-navy" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold text-ross-navy">{event.prizeCopy}</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                Competition prizes
              </p>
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

      {/* How it works */}
      <section id="overview" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-wider text-ross-maize-dark">
            How It Works
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-ross-navy sm:text-3xl">
            From product strategy to a live software demo
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted sm:text-base">
            Traditional case competitions stop at recommendations. This competition challenges
            business students to scope a real problem, architect a solution, and build a working
            prototype.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          <article className="rounded-xl border border-surface-border bg-white p-6 shadow-card">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-ross-maize-tint text-sm font-bold text-ross-navy">
              01
            </span>
            <h3 className="mt-4 text-base font-bold text-ross-navy">Form a Team &amp; Register</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Verify your <code className="font-mono text-xs">@umich.edu</code> email, declare your
              degree program, find teammates, and register your four-person team before the cutoff.
            </p>
          </article>

          <article className="rounded-xl border border-surface-border bg-white p-6 shadow-card">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-ross-maize-tint text-sm font-bold text-ross-navy">
              02
            </span>
            <h3 className="mt-4 text-base font-bold text-ross-navy">Round 1: Written Proposal</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              After kickoff and case release, submit an anonymized product white paper covering
              problem insight, solution design, architecture, and your plan to build with Devin.
            </p>
          </article>

          <article className="rounded-xl border border-surface-border bg-white p-6 shadow-card">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-ross-maize-tint text-sm font-bold text-ross-navy">
              03
            </span>
            <h3 className="mt-4 text-base font-bold text-ross-navy">Round 2: Live Software Demo</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Selected finalists build a working AI-powered prototype and present a live demo to
              judges at Ross.
            </p>
          </article>
        </div>
      </section>

      {/* Confirmed Technology Support / Sponsors */}
      {sponsors.length > 0 && <section className="border-y border-surface-border bg-surface-muted">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ross-maize-dark">
                Confirmed Sponsors &amp; Partners
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-ross-navy">
                Supporting the next generation of product builders
              </h2>
            </div>
            <p className="text-xs text-ink-muted">
              Additional sponsor announcements will appear here once finalized.
            </p>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-2">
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
                  <h3 className="text-lg font-bold text-ross-navy">{sponsor.name}</h3>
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
                    className="mt-4 inline-block text-sm font-semibold text-ross-navy underline decoration-ross-maize decoration-2 underline-offset-4 hover:text-ross-navy-soft"
                  >
                    Visit {sponsor.name} website
                  </a>
                )}
              </div>
            ))}

            <div className="rounded-xl border border-dashed border-surface-border bg-white/70 p-6">
              <div className="flex items-center gap-2 text-ross-navy">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                <h3 className="text-base font-bold">Proof by Example (&ldquo;Team Zero&rdquo;)</h3>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                This competition portal itself is built by the Ross Tech Club organizing committee
                using Devin—demonstrating how business students can direct AI software engineers to
                ship real products.
              </p>
            </div>
          </div>
        </div>
      </section>}

      {/* Confirmed Timeline */}
      <section id="timeline" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-wider text-ross-maize-dark">
            Confirmed Milestones
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-ross-navy sm:text-3xl">
            {event.termLabel} Schedule
          </h2>
          <p className="mt-2 text-sm text-ink-muted">
            All times in Eastern Time (Ann Arbor · America/Detroit). Additional submission deadlines
            and office hours will be posted once confirmed by the organizing committee.
          </p>
        </div>

        {milestones.length === 0 ? (
          <p className="mt-6 text-sm text-ink-muted">No published milestones yet.</p>
        ) : <ol className="mt-8 divide-y divide-surface-border rounded-xl border border-surface-border bg-white shadow-card">
          {milestones.map((milestone) => (
            <li
              key={milestone.id}
              className="flex flex-col gap-2 p-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <Calendar
                  className="mt-0.5 h-5 w-5 shrink-0 text-ross-navy"
                  aria-hidden="true"
                />
                <div>
                  <h3 className="text-base font-bold text-ross-navy">{milestone.title}</h3>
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
              <div className="flex items-center gap-2 pl-8 sm:pl-0">
                <span className="rounded-md bg-surface-muted px-3 py-1.5 font-mono text-xs font-semibold text-ross-navy">
                  {milestone.displayLabel}
                </span>
              </div>
            </li>
          ))}
        </ol>}

        <div className="mt-4 flex items-start gap-2 text-xs text-ink-muted">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ross-navy" aria-hidden="true" />
          <p>
            MaizePages is the official RSVP channel for the info session, kickoff, and finals.
            Competition team registration is managed separately on this platform once open.
          </p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20 border-t border-surface-border bg-surface-muted">
        <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-wider text-ross-maize-dark">FAQ</p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-ross-navy sm:text-3xl">
            Frequently asked questions
          </h2>

          <div className="mt-8 space-y-3">
            {faqs.length === 0 && <p className="text-sm text-ink-muted">No published questions yet.</p>}
            {faqs.map((item) => (
              <details
                key={item.id}
                className="group rounded-lg border border-surface-border bg-white p-5 shadow-card"
              >
                <summary className="cursor-pointer list-none text-sm font-bold text-ross-navy sm:text-base">
                  <span className="flex items-center justify-between gap-4">
                    <span>{item.question}</span>
                    <span
                      aria-hidden="true"
                      className="text-lg font-normal text-ink-muted transition-transform group-open:rotate-45"
                    >
                      +
                    </span>
                  </span>
                </summary>
                <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink-muted">{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
