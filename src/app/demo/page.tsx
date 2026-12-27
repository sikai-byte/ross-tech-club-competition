import { DemoPreview } from "@/components/demo-preview";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { APPROVED_EVENT_DEFAULTS } from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";

export default function DemoPage() {
  const features = getFeatureFlags();

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader features={features} fullBleed />
      <div className="flex-1">
        <DemoPreview />
      </div>
      <SiteFooter
        contactEmails={APPROVED_EVENT_DEFAULTS.contactEmails}
        maizepagesUrl={APPROVED_EVENT_DEFAULTS.maizepagesUrl}
      />
    </div>
  );
}
