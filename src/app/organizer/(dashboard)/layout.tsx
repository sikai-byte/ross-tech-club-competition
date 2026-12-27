import { OrganizerNav } from "@/components/organizer/nav";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { requireOrganizer } from "@/lib/organizer/guard";

// Per-user and authorization-gated: never prerender, even when built without Supabase env vars.
export const dynamic = "force-dynamic";

export default async function OrganizerLayout({ children }: { children: React.ReactNode }) {
  const { ctx } = await requireOrganizer();
  const flags = getFeatureFlags();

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
          <OrganizerNav
            kickoff={flags.participantResourcesEnabled}
            round1={flags.round1SubmissionsEnabled}
            finals={flags.finalsWorkflowEnabled}
            closeout={flags.closeoutWorkflowEnabled}
          />
        </div>
      </header>
      <main id="main-content" className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {children}
      </main>
    </div>
  );
}
