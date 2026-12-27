import Link from "next/link";
import { AgreementAcceptanceCard } from "@/components/agreement-acceptance-card";
import { ParticipantPage } from "@/components/participant-page";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { loadAgreements } from "@/lib/data/agreements";
import { formatEasternTime } from "@/lib/data/dashboard";

export default async function AgreementsPage() {
  const ctx = await getAuthenticatedContext();
  const { agreements, acceptances } = await loadAgreements(ctx);
  const hasBindingAgreement = agreements.some((agreement) => agreement.isBinding);
  return (
    <ParticipantPage user={ctx} eyebrow="Competition information" title="Rules & Privacy"
      description="Review the competition rules, how Ross Tech Club uses your information, and the status of participation terms.">
      {!hasBindingAgreement && (
        <p className="mb-5 rounded-xl border border-ross-maize-dark bg-ross-maize-tint p-4 text-sm text-ross-navy">
          <strong>Binding terms are not available.</strong> Profiles and team formation do not confirm competition registration.
        </p>
      )}
      <div className="space-y-5">
        {agreements.map((agreement) => {
          const receipt = acceptances.find((item) => item.agreementId === agreement.id);
          return (
            <article key={agreement.version} className="rounded-xl border border-surface-border bg-white p-5 shadow-card sm:p-7">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-ross-navy">
                <span className="rounded-full bg-surface-muted px-3 py-1.5">Version {agreement.version}</span>
                <span className="rounded-full bg-ross-maize-tint px-3 py-1.5">{agreement.isBinding
                  ? "Approved · Binding" : agreement.publicationStatus === "approved" ? "Approved · Non-binding" : "Provisional · Non-binding"}</span>
              </div>
              <h2 className="mb-4 mt-4 text-xl font-bold text-ross-navy">{agreement.title}</h2>
              <div className="space-y-4 whitespace-pre-line break-words text-sm leading-relaxed text-ink-muted">
                {agreement.body.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
              </div>
              {agreement.id && (
                <div className="mt-6 border-t border-surface-border pt-4">
                  {receipt && ctx ? (
                    <div className="space-y-1 rounded-lg bg-surface-muted p-4 text-sm text-ross-navy">
                      <p className="font-bold">Acceptance receipt</p>
                      <p>Version {agreement.version} accepted on {formatEasternTime(receipt.acceptedAt)}</p>
                      <p className="break-all">Participant: {ctx.email}</p>
                    </div>
                  ) : ctx?.roles.includes("participant") ? (
                    <AgreementAcceptanceCard agreementId={agreement.id} />
                  ) : !ctx ? (
                    <Link href="/auth/sign-in" className="text-sm font-semibold text-ross-navy underline">Sign in to record acceptance</Link>
                  ) : <p className="text-sm text-ink-muted">Acceptance is available to participants only.</p>}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </ParticipantPage>
  );
}
