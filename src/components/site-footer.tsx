import { isWebUrl } from "@/lib/content/links";

interface SiteFooterProps {
  contactEmails: string[];
  maizepagesUrl?: string | null;
}

export function SiteFooter({ contactEmails, maizepagesUrl }: SiteFooterProps) {
  return (
    <footer className="border-t border-surface-border bg-ross-navy-deep text-slate-200">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-3">
          <div>
            <p className="text-sm font-bold tracking-tight text-white">
              Ross Tech Club Product Case Competition
            </p>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Built by the Ross Tech Club organizing committee (&ldquo;Team Zero&rdquo;) using
              Devin.
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ross-maize">
              Organizer Contacts
            </p>
            <ul className="mt-3 space-y-1.5 text-sm">
              {contactEmails.map((email) => (
                <li key={email}>
                  <a
                    href={`mailto:${email}`}
                    className="text-slate-200 underline decoration-slate-500 underline-offset-4 hover:text-ross-maize"
                  >
                    {email}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ross-maize">
              Platform Notice
            </p>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              This is a student club-operated application, not an official University of Michigan
              information system. MaizePages remains the official event RSVP channel for the info
              session, kickoff, and finals.
            </p>
            {maizepagesUrl && isWebUrl(maizepagesUrl) && (
              <a
                href={maizepagesUrl}
                className="mt-3 inline-block text-sm underline underline-offset-4 hover:text-ross-maize"
              >
                View official listing on MaizePages
              </a>
            )}
          </div>
        </div>

        <div className="mt-10 border-t border-slate-800 pt-6 text-xs text-slate-400">
          All event times are displayed in Eastern Time (Ann Arbor · America/Detroit). Only
          organizer-approved dates and sponsor recognitions are published here.
        </div>
      </div>
    </footer>
  );
}
