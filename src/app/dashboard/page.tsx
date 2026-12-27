import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { APPROVED_EVENT_DEFAULTS } from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { getPublicEventContent } from "@/lib/content/public-content";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    redirect("/auth/sign-in");
  }

  let event;
  try {
    event = (await getPublicEventContent())?.event;
  } catch {
    event = APPROVED_EVENT_DEFAULTS;
  }
  const features = getFeatureFlags();

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader features={features} signedIn canEditContent={ctx.mfaLevel === "aal2" && ctx.roles.includes("organizer")} />
      <main id="main-content" className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-6">
        <h1 className="text-2xl font-bold text-ross-navy">Participant Dashboard</h1>
        <p className="mt-2 text-sm text-ink-muted">
          Signed in as <span className="font-mono">{ctx.email}</span> · MFA level:{" "}
          <span className="font-mono uppercase">{ctx.mfaLevel}</span>
        </p>
        {ctx.roles.includes("organizer") && (
          <p className="mt-4">
            <Link href="/organizer" className="text-sm font-semibold text-ross-navy underline">
              Open the organizer dashboard
            </Link>
          </p>
        )}
        <div className="mt-6 rounded-xl border border-surface-border bg-white p-6 shadow-card">
          {ctx.roles.length === 0 ? (
            <p className="text-sm text-ink-muted">
              No active competition role is assigned to this account yet. If you believe this is an
              error, contact the organizing committee.
            </p>
          ) : (
            <p className="text-sm text-ink-muted">
              Profile onboarding, team discovery, and registration workflows unlock in R1 once
              approved by the organizing committee.
            </p>
          )}
        </div>
      </main>
      {event && (
        <SiteFooter contactEmails={event.contactEmails} maizepagesUrl={event.maizepagesUrl} />
      )}
    </div>
  );
}
