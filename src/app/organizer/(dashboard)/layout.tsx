import Link from "next/link";
import { requireOrganizer } from "@/lib/organizer/guard";

const NAV = [
  ["/organizer", "Overview"],
  ["/organizer/roster", "Roster"],
  ["/organizer/teams", "Teams"],
  ["/organizer/access", "Access"],
  ["/organizer/audit", "Audit log"],
  ["/organizer/content", "Content"],
] as const;

// Per-user and authorization-gated: never prerender, even when built without Supabase env vars.
export const dynamic = "force-dynamic";

export default async function OrganizerLayout({ children }: { children: React.ReactNode }) {
  const { ctx } = await requireOrganizer();

  return (
    <div className="min-h-screen bg-surface-muted">
      <header className="border-b border-surface-border bg-ross-navy text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2 py-3">
            <p className="text-sm font-bold">
              Ross Tech Club · <span className="text-ross-maize">Organizer</span>
            </p>
            <p className="break-all text-xs text-white/80">{ctx.email}</p>
          </div>
          <nav aria-label="Organizer navigation" className="flex gap-4 overflow-x-auto pb-2 text-sm font-medium">
            {NAV.map(([href, label]) => (
              <Link key={href} href={href} className="whitespace-nowrap py-1 hover:text-ross-maize">
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main id="main-content" className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {children}
      </main>
    </div>
  );
}
