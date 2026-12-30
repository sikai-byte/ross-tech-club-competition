import { buttonClass, cardClass, inputClass, secondaryButtonClass } from "@/components/organizer/ui";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import type { GithubBranchesManageData } from "@/lib/github/model";

const action = "/api/organizer/kickoff";
const label = "block min-w-0 space-y-1 text-xs font-semibold text-ross-navy";
const disabled = "disabled:cursor-not-allowed disabled:opacity-50";

export function GithubBranches({ data }: { data: GithubBranchesManageData | null }) {
  const repo = data?.repo;
  const ready = data?.gates.kickoff_locked && data.gates.prompt_released;
  const canProvision = !!repo && data?.teams.some(({ team_number, branch }) => team_number !== null && branch?.provision_status !== "provisioned");
  const canRelease = ready && data?.teams.some(({ branch }) => branch?.provision_status === "provisioned" && !branch.released_at);
  return (
    <section className={`${cardClass} mt-4 space-y-4`}>
      <h2 className="text-lg font-bold text-ross-navy">GitHub Submission Repository &amp; Team Branches</h2>
      {!data ? <p role="alert" className="text-sm text-ink-muted">GitHub branch settings are unavailable. Please try again later.</p> : <>
        <p className="text-sm text-ink-muted">
          Teams submit on their assigned branches in one shared repository. Releasing the links here does not grant GitHub access;
          manage access to the repository separately in GitHub.
        </p>
        <form action={action} method="post" className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className={label}>Repository owner
              <input className={inputClass} name="repo_owner" defaultValue={repo?.repo_owner} maxLength={39} required />
            </label>
            <label className={label}>Repository name
              <input className={inputClass} name="repo_name" defaultValue={repo?.repo_name} maxLength={100} required />
            </label>
            <label className={label}>Default branch
              <input className={inputClass} name="default_branch" defaultValue={repo?.default_branch ?? "main"} maxLength={100} required />
            </label>
            <label className={label}>Branch prefix
              <input className={inputClass} name="branch_prefix" defaultValue={repo?.branch_prefix ?? "team-"} maxLength={40} />
            </label>
          </div>
          <button className={buttonClass} name="operation" value="github_configure" type="submit">Save repository settings</button>
        </form>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ross-navy">
          <li>Team formation: {data.gates.kickoff_locked ? "Locked" : "Not locked"}</li>
          <li>Case prompt: {data.gates.prompt_released ? "Released" : "Not released"}</li>
        </ul>
        <form action={action} method="post" className="flex flex-wrap gap-2">
          <button className={`${secondaryButtonClass} ${disabled}`} name="operation" value="github_provision"
            disabled={!canProvision} type="submit">Create or sync team branches</button>
          <button className={`${secondaryButtonClass} ${disabled}`} name="operation" value="github_release"
            disabled={!canRelease} type="submit">Release provisioned branches to teams</button>
        </form>
        {!ready && <p className="text-sm text-ink-muted">Lock team formation and release the case prompt before sharing branches with teams.</p>}
        {data.teams.length ? <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-ross-navy">
              <tr><th scope="col" className="p-2">Team number</th><th scope="col" className="p-2">Team name</th>
                <th scope="col" className="p-2">Branch</th><th scope="col" className="p-2">Provision status</th>
                <th scope="col" className="p-2">Release status</th></tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {data.teams.map(({ team_id, team_number, team_name, branch }) => <tr key={team_id}>
                <td className="p-2">{formatTeamNumber(team_number)}</td>
                <td className="p-2">{team_name}</td>
                <td className="p-2">{branch ? <code>{branch.branch_name}</code> : "—"}</td>
                <td className="p-2"><span className="capitalize">{branch?.provision_status ?? "pending"}</span>
                  {branch?.provision_error && <p className="text-xs text-red-800">{branch.provision_error}</p>}</td>
                <td className="p-2">{branch?.released_at ? "Released" : "Not released"}</td>
              </tr>)}
            </tbody>
          </table>
        </div> : <p className="text-sm text-ink-muted">No confirmed teams.</p>}
      </>}
    </section>
  );
}
