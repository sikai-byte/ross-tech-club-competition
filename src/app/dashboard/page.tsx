import { redirect } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { getPublicEventContent } from "@/lib/content/public-content";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    redirect("/auth/sign-in");
  }

  const content = await getPublicEventContent();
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
      {content && (
        <SiteFooter contactEmails={content.event.contactEmails} maizepagesUrl={content.event.maizepagesUrl} />
      )}
    </div>
  );
}
