import type { AuthenticatedContext } from "@/lib/auth/session";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/admin";
import { ensureTeamBranch, missingTokenMessage } from "./client";
import { buildTeamBranchName, githubRepoFields, type GithubBranchesManageData, type ParticipantTeamBranch } from "./model";

function clientFor(ctx: AuthenticatedContext | null, manage: boolean) {
  if (typeof window !== "undefined" || !getFeatureFlags().participantResourcesEnabled || !ctx || ctx.synthetic) return null;
  if (manage && (ctx.mfaLevel !== "aal2" || !ctx.roles.includes("organizer"))) return null;
  const client = createServiceRoleSupabaseClient();
  return client && { client, identity: { p_event: DEFAULT_EVENT_ID, p_user: ctx.userId, p_aal: ctx.mfaLevel } };
}

export async function loadGithubBranchesManage(ctx: AuthenticatedContext) {
  const access = clientFor(ctx, true);
  if (!access) return null;
  const result = await access.client.rpc("github_branches_read", { ...access.identity, p_manage: true });
  if (result.error) throw new Error("Unable to load GitHub branch settings.");
  return result.data as GithubBranchesManageData;
}

export async function loadParticipantTeamBranch(ctx: AuthenticatedContext | null) {
  const access = clientFor(ctx, false);
  if (!access) return null;
  const result = await access.client.rpc("github_branches_read", access.identity);
  if (result.error) throw new Error("Unable to load the team's GitHub branch.");
  return (result.data as { team_branch: ParticipantTeamBranch | null } | null)?.team_branch ?? null;
}

export async function saveGithubRepoConfig(ctx: AuthenticatedContext, input: unknown) {
  const access = clientFor(ctx, true);
  if (!access) return { ok: false, error: "github_save" } as const;
  const parsed = githubRepoFields.safeParse(input);
  if (!parsed.success) return { ok: false, error: "github_input" } as const;
  const { repo_owner, repo_name, default_branch, branch_prefix } = parsed.data;
  const result = await access.client.rpc("github_repo_configure", {
    ...access.identity, p_owner: repo_owner, p_name: repo_name, p_default_branch: default_branch, p_branch_prefix: branch_prefix,
  });
  if (result.error) return { ok: false, error: result.error.code === "PT409" ? "github_repo_locked" : "github_save" } as const;
  return { ok: true } as const;
}

export async function provisionTeamBranches(ctx: AuthenticatedContext, teamId?: string) {
  const access = clientFor(ctx, true);
  if (!access) return { ok: false, error: "github_save" } as const;
  const token = process.env.GITHUB_SUBMISSIONS_TOKEN;
  if (!token?.trim()) return { ok: false, error: "github_token", message: missingTokenMessage } as const;

  const data = await loadGithubBranchesManage(ctx);
  if (!data?.repo) return { ok: false, error: "github_config_required" } as const;
  const { repo_owner: owner, repo_name: repo, branch_prefix: prefix, default_branch: baseBranch } = data.repo;
  let failed = false;
  let found = !teamId;
  for (const team of data.teams) {
    if (teamId && team.team_id !== teamId) continue;
    found = true;
    if (team.team_number === null) {
      failed = true;
      continue;
    }
    const branchName = team.branch?.provision_status === "provisioned"
      ? team.branch.branch_name : buildTeamBranchName(prefix, team.team_number, team.team_name);
    const outcome = await ensureTeamBranch({ owner, repo, baseBranch, branchName, token });
    const result = await access.client.rpc("github_branch_record_provision", {
      ...access.identity, p_team_id: team.team_id, p_branch_name: outcome.branchName,
      p_base_branch: baseBranch, p_base_sha: outcome.baseSha,
      p_status: outcome.ok ? "provisioned" : "failed", p_error: outcome.error,
      p_repo_owner: owner, p_repo_name: repo,
    });
    if (result.error) {
      failed = true;
      if (result.error.code === "23505") continue;
      break;
    }
    if (!outcome.ok) failed = true;
  }
  return found && !failed ? { ok: true } as const : { ok: false, error: "github_provision" } as const;
}

export async function releaseTeamBranches(ctx: AuthenticatedContext, teamId?: string) {
  const access = clientFor(ctx, true);
  if (!access) return { ok: false, error: "github_save" } as const;
  const result = await access.client.rpc("github_branches_release", { ...access.identity, p_team_id: teamId ?? null });
  if (result.error) return { ok: false, error: result.error.code === "PT409" ? "github_gates" : "github_save" } as const;
  return { ok: true } as const;
}
