import { DirectoryView } from "@/components/teams/directory-view";
import {
  loadParticipantWorkspace,
  ParticipantPage,
  UnavailableNotice,
} from "@/components/teams/participant-page";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import type { TeamDirectory } from "@/lib/teams/types";

export const dynamic = "force-dynamic";

export default async function FindTeammatesPage() {
  const { supabase, workspace } = await loadParticipantWorkspace("teamDiscoveryEnabled");
  const { data } = await supabase.rpc("get_team_directory", { p_event_id: DEFAULT_EVENT_ID });

  return (
    <ParticipantPage title="Find teammates">
      {workspace && data ? (
        <DirectoryView
          workspace={workspace}
          directory={data as TeamDirectory}
          teamActions={getFeatureFlags().registrationEnabled}
        />
      ) : (
        <UnavailableNotice />
      )}
    </ParticipantPage>
  );
}
