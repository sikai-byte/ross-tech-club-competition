type Connection = { owner: string; repo: string; token?: string; fetchImpl?: typeof fetch };

export const missingTokenMessage = "GitHub branch provisioning requires the server's GITHUB_SUBMISSIONS_TOKEN.";

class GithubRequestError extends Error {}

function request({ owner, repo, token, fetchImpl = fetch }: Connection, path: string, body?: object) {
  if (typeof window !== "undefined") throw new Error("The GitHub submissions client is server-only.");
  if (!token?.trim()) throw new GithubRequestError(missingTokenMessage);
  return fetchImpl(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token.trim()}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
}

export async function getBranchHeadSha(connection: Connection & { branch: string }) {
  const response = await request(connection, `/branches/${encodeURIComponent(connection.branch)}`);
  if (!response.ok) throw new GithubRequestError(`GitHub could not read the base branch (HTTP ${response.status}).`);
  const data = await response.json().catch(() => null);
  const sha: unknown = data?.commit?.sha;
  if (typeof sha !== "string" || !/^[a-f0-9]{40}$/i.test(sha)) throw new GithubRequestError("GitHub did not return a valid base branch SHA.");
  return sha;
}

export async function createBranchRef(connection: Connection & { branchName: string; baseSha: string }) {
  const response = await request(connection, "/git/refs", {
    ref: `refs/heads/${connection.branchName}`, sha: connection.baseSha,
  });
  if (response.ok) return { alreadyExists: false };
  if (response.status === 422) {
    const data = await response.json().catch(() => null);
    if (typeof data?.message === "string" && /^reference already exists[.!]?$/i.test(data.message.trim())) {
      return { alreadyExists: true };
    }
  }
  throw new GithubRequestError(`GitHub could not create the team branch (HTTP ${response.status}).`);
}

export async function ensureTeamBranch(connection: Connection & { baseBranch: string; branchName: string }) {
  const { branchName, baseBranch } = connection;
  let baseSha: string | null = null;
  try {
    if (baseBranch === branchName) throw new GithubRequestError("The team branch cannot be the repository's base branch.");
    baseSha = await getBranchHeadSha({ ...connection, branch: baseBranch });
    const { alreadyExists } = await createBranchRef({ ...connection, baseSha });
    return { ok: true as const, branchName, baseSha, alreadyExists, error: null };
  } catch (error) {
    const message = error instanceof GithubRequestError ? error.message : "Unable to reach GitHub. Try again.";
    return { ok: false as const, branchName, baseSha, alreadyExists: false, error: message };
  }
}
