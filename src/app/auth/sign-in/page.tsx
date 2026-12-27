import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { SignInForm } from "@/components/sign-in-form";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { APPROVED_EVENT_DEFAULTS } from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { getPublicEventContent } from "@/lib/content/public-content";

export const dynamic = "force-dynamic";

export default async function SignInPage() {
  if (await getAuthenticatedContext()) redirect("/dashboard");

  let event;
  try {
    event = (await getPublicEventContent())?.event;
  } catch {
    event = APPROVED_EVENT_DEFAULTS;
  }
  const features = getFeatureFlags();

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader features={features} />
      <main id="main-content" className="flex-1 bg-surface-muted px-4 py-12 sm:px-6 lg:px-8">
        <SignInForm registrationEnabled={features.registrationEnabled} />
        <p className="mt-6 text-center text-xs text-ink-muted">
          <Link href="/" className="underline underline-offset-4 hover:text-ross-navy">
            Back to competition overview
          </Link>
        </p>
      </main>
      {event && (
        <SiteFooter contactEmails={event.contactEmails} maizepagesUrl={event.maizepagesUrl} />
      )}
    </div>
  );
}
