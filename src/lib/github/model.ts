import { z } from "zod";

const invalidRef = /[\x00-\x20\x7f~^:?*[\\]|\.\.|@\{|^[-/]|\/\/|(?:^|\/)\.|\.lock\//;

export const githubRepoFields = z.object({
  repo_owner: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/),
  repo_name: z.string().trim().regex(/^[A-Za-z0-9._-]{1,100}$/).refine((name) => name !== "." && name !== ".."),
  default_branch: z.string().trim().min(1).max(100)
    .refine((branch) => !invalidRef.test(branch) && branch !== "@" && !/[/.]$|\.lock$/.test(branch)),
  branch_prefix: z.string().trim().max(40).refine((prefix) => !invalidRef.test(prefix)),
});

export type GithubRepoFields = z.infer<typeof githubRepoFields>;

function slug(value: string) {
  return value.normalize("NFKD").replace(/\p{Mark}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export function buildTeamBranchName(prefix: string, teamNumber: number, teamName: string): string {
  const number = String(teamNumber).padStart(2, "0");
  const name = slug(teamName);
  return [slug(prefix).slice(0, 40).replace(/-+$/, ""), number, name].filter(Boolean)
    .join("-").slice(0, 80).replace(/-+$/, "");
}

export interface GithubRepoConfig extends GithubRepoFields {
  event_id: string;
  branches_released_at: string | null;
  updated_at: string;
  updated_by: string | null;
}

export interface TeamGithubBranchRow {
  id: string;
  event_id: string;
  team_id: string;
  branch_name: string;
  base_branch: string;
  base_sha: string | null;
  provision_status: "pending" | "provisioned" | "failed";
  provision_error: string | null;
  provisioned_at: string | null;
  released_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GithubBranchesManageData {
  repo: GithubRepoConfig | null;
  gates: {
    kickoff_locked: boolean;
    kickoff_locked_at: string | null;
    prompt_released: boolean;
    prompt_released_at: string | null;
  };
  teams: { team_id: string; team_number: number | null; team_name: string; branch: TeamGithubBranchRow | null }[];
}

export interface ParticipantTeamBranch {
  repo_owner: string;
  repo_name: string;
  repo_url: string;
  branch_name: string;
  branch_url: string;
  base_branch: string;
  released_at: string;
}
