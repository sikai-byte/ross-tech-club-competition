import { notFound } from "next/navigation";
import Link from "next/link";
import { LandingSections } from "@/components/landing-sections";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { getPublicEventContent, getPublicRegistrationStatus } from "@/lib/content/public-content";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [content, auth] = await Promise.all([getPublicEventContent(), getAuthenticatedContext()]);
  if (!content) notFound();

  const features = getFeatureFlags();
  const registrationStatus = getPublicRegistrationStatus(content.event, features.registrationEnabled);
  const round1 = features.round1SubmissionsEnabled ? createServiceRoleSupabaseClient() : null;
  const finalists = round1 ? await round1.rpc("round1_read", {
    p_event: DEFAULT_EVENT_ID, p_user: null, p_aal: "aal1", p_view: "finalists",
  }) : null;

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader
        features={{ ...features, registrationEnabled: registrationStatus === "open" }}
        signedIn={Boolean(auth)}
        canEditContent={auth?.mfaLevel === "aal2" && auth.roles.includes("organizer")}
      />
      <div className="flex-1">
        <LandingSections
          {...content}
          registrationStatus={registrationStatus}
          signedIn={Boolean(auth)}
        />
        {Array.isArray(finalists?.data) && <div className="mx-auto max-w-6xl px-6 py-6">
          <Link href="/round1/finalists" className="font-semibold text-ross-navy underline underline-offset-4">View the approved Round 1 finalist list</Link>
        </div>}
      </div>
      <SiteFooter contactEmails={content.event.contactEmails} maizepagesUrl={content.event.maizepagesUrl} />
    </div>
  );
}
