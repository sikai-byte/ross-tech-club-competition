import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { loadOwnProfile } from "@/lib/data/profile";
import { ParticipantPage } from "@/components/participant-page";
import { ProfileForm } from "@/components/profile-form";

export default async function OnboardingPage() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) redirect("/auth/sign-in");
  if (!ctx.roles.includes("participant")) redirect("/dashboard");
  const profile = await loadOwnProfile(ctx);
  if (profile?.onboardingCompletedAt && !ctx.synthetic) redirect("/dashboard");

  return (
    <ParticipantPage user={ctx} eyebrow="Participant onboarding" title="Create your profile"
      description="Tell us your name and degree program so we can determine the next steps for competition eligibility.">
      {profile ? <ProfileForm profile={profile} onboarding synthetic={ctx.synthetic} /> :
        <p role="alert" className="rounded-xl bg-white p-5 text-sm text-ink-muted">Your profile is not ready. Sign out and sign in again to finish setting up your account.</p>}
      <p className="mt-5 text-sm text-ink-muted">
        <Link href="/agreements" className="font-semibold text-ross-navy underline underline-offset-4">Read the rules and privacy notice</Link>.
        Saving a profile does not register you for the competition.
      </p>
    </ParticipantPage>
  );
}
