import {
  loadParticipantWorkspace,
  ParticipantPage,
  UnavailableNotice,
} from "@/components/teams/participant-page";
import { AccessDevin } from "@/components/teams/access-devin";
import { TeamView } from "@/components/teams/team-view";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { loadKickoff } from "@/lib/kickoff/server";

export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const { ctx, workspace } = await loadParticipantWorkspace("registrationEnabled");
  const features = getFeatureFlags();
  const status = workspace?.team?.status;
  const kickoff = features.participantResourcesEnabled && (status === "registered" || status === "locked")
    ? await loadKickoff(ctx).catch(() => null)
    : null;

  return (
    <ParticipantPage title="My team">
      {workspace ? (
        <>
          <TeamView workspace={workspace} directory={features.teamDiscoveryEnabled} confirmedRoster={kickoff?.team?.members} />
          {kickoff?.onboarding && kickoff.devin_status && (
            <AccessDevin onboarding={kickoff.onboarding} status={kickoff.devin_status} />
          )}
        </>
      ) : (
        <UnavailableNotice />
      )}
    </ParticipantPage>
  );
}
