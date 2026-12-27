import { formatEasternTime } from "@/lib/data/dashboard";
import { DEVIN_STATUSES, type DevinStatus, type Onboarding } from "@/lib/kickoff/model";

const link = "font-semibold text-ross-navy underline underline-offset-4";

export function AccessDevin({ onboarding, status }: { onboarding: Onboarding; status: DevinStatus }) {
  return (
    <section id="access-devin" className="scroll-mt-24 rounded-xl border border-surface-border bg-white p-5 shadow-card sm:p-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-ross-navy">Access Devin</h2>
        <p className="rounded-full bg-ross-maize-tint px-3 py-1 text-xs font-semibold text-ross-navy">
          Your access: {DEVIN_STATUSES[status]}
        </p>
      </div>
      <div className="space-y-3 text-sm text-ink-muted">
        <p className="whitespace-pre-line break-words">{onboarding.instructions}</p>
        <a href={onboarding.access_url} className={link}>Open Devin access instructions</a>
        <div>
          <h3 className="font-semibold text-ross-navy">Acceptable use</h3>
          <p className="whitespace-pre-line break-words">{onboarding.acceptable_use}</p>
        </div>
        <div>
          <h3 className="font-semibold text-ross-navy">Office hours</h3>
          <p className="whitespace-pre-line break-words">{onboarding.office_hours || "Not announced yet."}</p>
          {onboarding.office_hours_url && <a href={onboarding.office_hours_url} className={link}>Open office hours information</a>}
        </div>
        {onboarding.release_at && <p className="text-xs">Released {formatEasternTime(onboarding.release_at)}</p>}
      </div>
    </section>
  );
}
