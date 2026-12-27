import Link from "next/link";
import { redirect } from "next/navigation";
import { ParticipantPage } from "@/components/participant-page";
import { ProfileForm } from "@/components/profile-form";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { getBindingAgreementStatus, loadAgreements } from "@/lib/data/agreements";
import { loadOwnProfile } from "@/lib/data/profile";
import { computeDashboardNextAction } from "@/lib/domain/profile";

export default async function ProfilePage() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) redirect("/auth/sign-in");

  const profile = await loadOwnProfile(ctx);
  const participant = ctx.roles.includes("participant");
  if (participant && profile && !profile.onboardingCompletedAt) redirect("/onboarding");
  const agreementStatus = getBindingAgreementStatus(await loadAgreements(ctx));
  const eligibility = profile && computeDashboardNextAction({
    profile, participant, ...agreementStatus, team: null, registrationOpen: false,
  });

  return (
    <ParticipantPage user={ctx} eyebrow="Your account" title="Your profile"
      description="Manage your degree declaration and the optional details you share for teammate discovery.">
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ross-navy">
        {eligibility && <p className="rounded-full bg-ross-maize-tint px-3 py-1.5 font-semibold">{eligibility.eligibilityLabel}</p>}
        <Link href="/agreements" className="font-semibold underline underline-offset-4">{agreementStatus.label}</Link>
      </div>
      {profile && participant ? <ProfileForm profile={profile} /> :
        <p className="rounded-xl bg-white p-5 text-sm text-ink-muted">
          {profile ? "Profile editing is available to active participants." : "Your profile is not ready. Sign out and sign in again to finish setting up your account."}
        </p>}
    </ParticipantPage>
  );
}
