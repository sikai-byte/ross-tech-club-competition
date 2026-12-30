import {
  loadParticipantWorkspace,
  ParticipantPage,
  UnavailableNotice,
} from "@/components/teams/participant-page";
import { AccessDevin } from "@/components/teams/access-devin";
import { ProjectGithubBranch } from "@/components/teams/project-github-branch";
import { TeamView } from "@/components/teams/team-view";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { loadParticipantTeamBranch } from "@/lib/github/server";
import { loadKickoff } from "@/lib/kickoff/server";

export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const { ctx, workspace } = await loadParticipantWorkspace("registrationEnabled");
  const features = getFeatureFlags();
  const status = workspace?.team?.status;
  const [kickoff, branch] = features.participantResourcesEnabled && (status === "registered" || status === "locked")
    ? await Promise.all([loadKickoff(ctx).catch(() => null), loadParticipantTeamBranch(ctx).catch(() => null)])
    : [null, null];

  return (
    <ParticipantPage title="My team">
      {workspace ? (
        <>
          <TeamView workspace={workspace} directory={features.teamDiscoveryEnabled} confirmedRoster={kickoff?.team?.members} />
          {branch && <ProjectGithubBranch branch={branch} />}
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
