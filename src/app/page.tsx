import { LandingSections } from "@/components/landing-sections";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  APPROVED_EVENT_DEFAULTS,
  APPROVED_FAQ_DEFAULTS,
  APPROVED_MILESTONES_DEFAULTS,
  APPROVED_SPONSORS_DEFAULTS,
  filterApprovedMilestones,
  filterApprovedSponsors,
} from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";

export default function HomePage() {
  const features = getFeatureFlags();
  const approvedMilestones = filterApprovedMilestones(APPROVED_MILESTONES_DEFAULTS);
  const approvedSponsors = filterApprovedSponsors(APPROVED_SPONSORS_DEFAULTS);

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader features={features} />
      <div className="flex-1">
        <LandingSections
          event={APPROVED_EVENT_DEFAULTS}
          milestones={approvedMilestones}
          sponsors={approvedSponsors}
          faqs={APPROVED_FAQ_DEFAULTS}
          features={features}
        />
      </div>
      <SiteFooter contactEmails={APPROVED_EVENT_DEFAULTS.contactEmails} />
    </div>
  );
}
