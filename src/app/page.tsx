import { notFound } from "next/navigation";
import { LandingSections } from "@/components/landing-sections";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { getPublicEventContent, getPublicRegistrationStatus } from "@/lib/content/public-content";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [content, auth] = await Promise.all([getPublicEventContent(), getAuthenticatedContext()]);
  if (!content) notFound();

  const features = getFeatureFlags();
  const registrationStatus = getPublicRegistrationStatus(content.event, features.registrationEnabled);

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
      </div>
      <SiteFooter contactEmails={content.event.contactEmails} maizepagesUrl={content.event.maizepagesUrl} />
    </div>
  );
}
