import Link from "next/link";
import { cardClass, formatEastern, linkClass, PageTitle, secondaryButtonClass } from "@/components/organizer/ui";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { loadOrganizerSnapshot } from "@/lib/organizer/data";
import { requireOrganizer } from "@/lib/organizer/guard";
import { buildOverview } from "@/lib/organizer/roster";

export default async function OrganizerOverviewPage() {
  const { supabase } = await requireOrganizer();
  const snapshot = await loadOrganizerSnapshot(supabase, DEFAULT_EVENT_ID);
  const counts = buildOverview(snapshot);
  const { event } = snapshot;

  const stats: [string, number, string][] = [
    ["Verified accounts", counts.verifiedAccounts, "/organizer/roster"],
    ["Eligible profiles", counts.eligibleProfiles, "/organizer/roster"],
    ["Discoverable students", counts.discoverableStudents, "/organizer/roster"],
    ["Forming teams", counts.formingTeams, "/organizer/teams?status=forming"],
    ["Completed registrations", counts.completedRegistrations, "/organizer/teams?status=registered"],
    ["Pending reviews", counts.pendingReviews, "/organizer/teams?status=pending_review"],
  ];

  return (
    <>
      <PageTitle title="Overview">
        Registration {event.registration_enabled ? "enabled" : "disabled"} · Closes{" "}
        {event.registration_close_at ? `${formatEastern(event.registration_close_at)} ET` : "not set"} ·
        Capacity {event.max_registered_participants ?? "not capped"}
      </PageTitle>

      <section className={`${cardClass} mb-4 border-l-4 border-l-ross-maize`}>
        <h2 className="text-sm font-semibold text-ink-muted">
          Registered participants (Devin credit allocation)
        </h2>
        <p data-testid="registered-participants" className="mt-1 text-4xl font-bold text-ross-navy">
          {counts.registeredParticipants}
        </p>
        <p className="mt-1 text-xs text-ink-muted">
          Accepted members of registered or locked teams only.
        </p>
      </section>

      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {stats.map(([label, value, href]) => (
          <li key={label}>
            <Link href={href} className={`${cardClass} block h-full hover:border-ross-navy`}>
              <span className="block text-xs font-semibold text-ink-muted">{label}</span>
              <span className="mt-1 block text-2xl font-bold text-ross-navy">{value}</span>
            </Link>
          </li>
        ))}
      </ul>

      <section className={`${cardClass} mt-6`}>
        <h2 className="text-lg font-bold text-ross-navy">Private exports</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Each download is recorded in the <Link href="/organizer/audit" className={linkClass}>audit log</Link>.
          Do not share participant data with Cognition without approval and notice to participants; the
          provisioning list holds only names and emails of registered participants.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          {/* Plain anchors: these are downloads and must not be prefetched. */}
          {/* eslint-disable @next/next/no-html-link-for-pages */}
          <a href="/organizer/export/roster" className={secondaryButtonClass}>
            Download roster CSV
          </a>
          <a href="/organizer/export/cognition_provisioning" className={secondaryButtonClass}>
            Download Cognition provisioning list
          </a>
          {/* eslint-enable @next/next/no-html-link-for-pages */}
        </div>
      </section>
    </>
  );
}
