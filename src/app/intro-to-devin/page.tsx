import type { Metadata } from "next";
import { IntroToDevinGuide } from "@/components/intro-to-devin-guide";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { APPROVED_EVENT_DEFAULTS } from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { getPublicEventContent, getPublicRegistrationStatus } from "@/lib/content/public-content";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Intro to Devin · Ross Tech Club Product Case Competition",
  description:
    "Beginner-friendly Devin onboarding guide adapted from Cognition's official videos and documentation for Ross Tech Club competition teams.",
};

export default async function IntroToDevinPage() {
  const [content, auth] = await Promise.all([getPublicEventContent(), getAuthenticatedContext()]);
  const event = content?.event ?? APPROVED_EVENT_DEFAULTS;
  const features = getFeatureFlags();
  const registrationStatus = getPublicRegistrationStatus(event, features.registrationEnabled);

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader
        features={{ ...features, registrationEnabled: registrationStatus === "open" }}
        signedIn={Boolean(auth)}
        canEditContent={auth?.mfaLevel === "aal2" && auth.roles.includes("organizer")}
      />
      <div className="flex-1">
        <IntroToDevinGuide />
      </div>
      <SiteFooter contactEmails={event.contactEmails} maizepagesUrl={event.maizepagesUrl} />
    </div>
  );
}
