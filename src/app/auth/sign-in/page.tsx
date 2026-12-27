import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { SignInForm } from "@/components/sign-in-form";
import { APPROVED_EVENT_DEFAULTS } from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";

export default function SignInPage() {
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
      <SiteFooter contactEmails={APPROVED_EVENT_DEFAULTS.contactEmails} />
    </div>
  );
}
