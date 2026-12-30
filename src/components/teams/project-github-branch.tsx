import type { ParticipantTeamBranch } from "@/lib/github/model";

export function ProjectGithubBranch({ branch }: { branch: ParticipantTeamBranch }) {
  const link = "font-semibold text-ross-navy underline underline-offset-4";
  return (
    <section className="space-y-2 rounded-xl border border-surface-border bg-white p-5 shadow-card">
      <h2 className="text-lg font-bold text-ross-navy">Project GitHub Branch</h2>
      <p className="text-sm text-ink-muted">Repository: <a className={link} href={branch.repo_url}>{branch.repo_owner}/{branch.repo_name}</a></p>
      <p className="break-words text-sm text-ink-muted">Assigned branch: <a className={link} href={branch.branch_url}><code>{branch.branch_name}</code></a></p>
      <p className="break-words text-sm text-ink-muted">After cloning the repository, run <code>git checkout {branch.branch_name}</code>.</p>
    </section>
  );
}
