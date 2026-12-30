// @vitest-environment node
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { GithubBranches } from "@/components/organizer/github-branches";
import { ProjectGithubBranch } from "@/components/teams/project-github-branch";
import { ensureTeamBranch } from "@/lib/github/client";
import { buildTeamBranchName, githubRepoFields } from "@/lib/github/model";

const config = { repo_owner: "Ross-Tech", repo_name: "project.submissions", default_branch: "main", branch_prefix: "team-" };
const sha = "a".repeat(40);
const connection = { owner: "Ross-Tech", repo: "Submissions", baseBranch: "release/main", branchName: "team-01-maize", token: "synthetic" };
const head = () => Response.json({ commit: { sha } });

it("shows organizer empty and unavailable states without enabling release", () => {
  const unavailable = renderToStaticMarkup(createElement(GithubBranches, { data: null }));
  expect(unavailable).toContain("GitHub branch settings are unavailable.");
  const empty = renderToStaticMarkup(createElement(GithubBranches, { data: {
    repo: null, teams: [],
    gates: { kickoff_locked: true, kickoff_locked_at: "2027-01-01", prompt_released: false, prompt_released_at: null },
  } }));
  expect(empty).toContain("No confirmed teams.");
  expect(empty).toMatch(/<button[^>]*disabled[^>]*>Release provisioned branches to teams/);
  expect(empty).toContain("Lock team formation and release the case prompt");
});

it("renders the assigned repository and checkout instructions", () => {
  const html = renderToStaticMarkup(createElement(ProjectGithubBranch, { branch: {
    repo_owner: "Acme", repo_name: "Submissions", repo_url: "https://github.com/Acme/Submissions",
    branch_name: "team-01-maize", branch_url: "https://github.com/Acme/Submissions/tree/team-01-maize",
    base_branch: "main", released_at: "2027-01-01",
  } }));
  expect(html).toContain('href="https://github.com/Acme/Submissions"');
  expect(html).toContain('href="https://github.com/Acme/Submissions/tree/team-01-maize"');
  expect(html).toContain("<code>git checkout team-01-maize</code>");
});

describe("GitHub repository config and team refs", () => {
  it("makes deterministic refs with stable team numbers and sanitized names", () => {
    expect(buildTeamBranchName("team-", 1, "Mäize Builders!")).toBe("team-01-maize-builders");
    expect(buildTeamBranchName("Fall / Teams_", 125, "A   /   B")).toBe("fall-teams-125-a-b");
    expect(buildTeamBranchName("", 2, "😀 ...")).toBe("02");
    const long = buildTeamBranchName("team-", 2, "a-".repeat(100));
    expect(long.length).toBeLessThanOrEqual(80);
    expect(long).toMatch(/^team-02-[a-z0-9-]+[a-z0-9]$/);
  });

  it("accepts valid git references and an empty prefix", () => {
    expect(githubRepoFields.parse(config)).toEqual(config);
    expect(githubRepoFields.safeParse({ ...config, default_branch: "release/main", branch_prefix: "" }).success).toBe(true);
  });

  it.each([
    { repo_owner: "-owner" }, { repo_name: "repo/path" }, { repo_name: ".." }, { default_branch: "" },
    { default_branch: "main branch" }, { default_branch: "bad..main" }, { default_branch: "foo.lock/main" },
    { default_branch: "main\\" }, { default_branch: "main[" }, { default_branch: "@{" },
    { branch_prefix: "team:" }, { branch_prefix: "a".repeat(41) },
  ])("rejects invalid configuration (%o)", (invalid) => {
    expect(githubRepoFields.safeParse({ ...config, ...invalid }).success).toBe(false);
  });
});

describe("GitHub REST branch provisioning", () => {
  it("reads the encoded base branch and posts a new ref from its HEAD", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(head())
      .mockResolvedValueOnce(Response.json({}, { status: 201 }));
    expect(await ensureTeamBranch({ ...connection, fetchImpl })).toEqual({
      ok: true, branchName: connection.branchName, baseSha: sha, alreadyExists: false, error: null,
    });
    expect(fetchImpl).toHaveBeenNthCalledWith(1, "https://api.github.com/repos/Ross-Tech/Submissions/branches/release%2Fmain",
      expect.objectContaining({ method: "GET", headers: expect.objectContaining({ Authorization: "Bearer synthetic" }) }));
    expect(fetchImpl).toHaveBeenNthCalledWith(2, "https://api.github.com/repos/Ross-Tech/Submissions/git/refs",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ ref: "refs/heads/team-01-maize", sha }) }));
  });

  it("accepts only the idempotent already-exists conflict", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(head())
      .mockResolvedValueOnce(Response.json({ message: "Reference already exists" }, { status: 422 }));
    expect(await ensureTeamBranch({ ...connection, fetchImpl })).toMatchObject({ ok: true, alreadyExists: true });
  });

  it("doesn't call GitHub without a token", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    expect(await ensureTeamBranch({ ...connection, token: "", fetchImpl })).toMatchObject({
      ok: false, baseSha: null, error: expect.stringContaining("GITHUB_SUBMISSIONS_TOKEN"),
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("returns safe errors for API failures and generic 422s", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ message: "private" }, { status: 403 }));
    expect(await ensureTeamBranch({ ...connection, fetchImpl })).toMatchObject({
      ok: false, baseSha: null, error: "GitHub could not read the base branch (HTTP 403).",
    });
    fetchImpl.mockResolvedValueOnce(head()).mockResolvedValueOnce(Response.json({ message: "Validation Failed" }, { status: 422 }));
    expect(await ensureTeamBranch({ ...connection, fetchImpl })).toMatchObject({
      ok: false, baseSha: sha, error: "GitHub could not create the team branch (HTTP 422).",
    });
  });
});
