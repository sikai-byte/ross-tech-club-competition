import {
  loadParticipantWorkspace,
  ParticipantPage,
  UnavailableNotice,
} from "@/components/teams/participant-page";
import { TeamView } from "@/components/teams/team-view";
import { getFeatureFlags } from "@/lib/config/feature-flags";

export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const { workspace } = await loadParticipantWorkspace("registrationEnabled");

  return (
    <ParticipantPage title="My team">
      {workspace ? (
        <TeamView workspace={workspace} directory={getFeatureFlags().teamDiscoveryEnabled} />
      ) : (
        <UnavailableNotice />
      )}
    </ParticipantPage>
  );
}
