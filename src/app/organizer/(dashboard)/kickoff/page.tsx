import { notFound } from "next/navigation";
import { GithubBranches } from "@/components/organizer/github-branches";
import { Badge, buttonClass, cardClass, inputClass, PageTitle, secondaryButtonClass } from "@/components/organizer/ui";
import { formatEasternTime } from "@/lib/data/dashboard";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import { loadGithubBranchesManage } from "@/lib/github/server";
import { AUDIENCES, DEVIN_STATUSES, MATERIAL_KINDS, type KickoffData, type Material } from "@/lib/kickoff/model";
import { kickoffEnabled, loadKickoff } from "@/lib/kickoff/server";
import { requireOrganizer } from "@/lib/organizer/guard";

const heading = "mb-3 text-lg font-bold text-ross-navy";
const label = "block min-w-0 space-y-1 text-xs font-semibold text-ross-navy";
const action = "/api/organizer/kickoff";
const errors: Record<string, string> = {
  size: "Choose a non-empty file no larger than 3 MiB.",
  input: "Check all required fields and try again.",
  upload: "Check the file, synthetic-data confirmation and audience. The full dataset cannot be public.",
  onboarding: "Check the required onboarding fields and enter HTTPS links.",
  lock: "Enter an audit reason and confirm the registration lock.",
  schedule: "Choose an unambiguous future date and time in Eastern Time.",
  save: "That change could not be saved. Refresh to check the current state and try again.",
  github_input: "Enter a valid GitHub owner, repository, default branch, and branch prefix.",
  github_save: "The GitHub branch change could not be saved. Refresh and try again.",
  github_repo_locked: "The shared repository cannot change after a branch has been provisioned.",
  github_token: "Set the server's GITHUB_SUBMISSIONS_TOKEN before creating branches.",
  github_config_required: "Save the shared GitHub repository settings before creating branches.",
  github_provision: "One or more team branches could not be provisioned. Review the status below and try again.",
  github_gates: "Lock team formation and release the case prompt before sharing branches with teams.",
};

function UploadForm() {
  return (
    <section className={cardClass}>
      <h2 className={heading}>Upload a draft</h2>
      <p className="mb-3 text-sm text-ink-muted">Each upload creates a new version. It stays private until you publish or schedule it.</p>
      <form className="grid gap-3 sm:grid-cols-2" action={action} method="post" encType="multipart/form-data">
        <input type="hidden" name="operation" value="upload" />
        <label className={label}>Material type
          <select className={inputClass} name="kind">
            {Object.entries(MATERIAL_KINDS).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
          </select>
        </label>
        <label className={label}>Audience
          <select className={inputClass} name="audience" defaultValue="registered_teams">
            {Object.entries(AUDIENCES).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
          </select>
        </label>
        <label className={`${label} sm:col-span-2`}>Title
          <input className={inputClass} name="title" maxLength={120} required />
        </label>
        <label className={`${label} sm:col-span-2`}>Update announcement (optional)
          <textarea className={inputClass} name="update_note" rows={2} maxLength={1000} />
        </label>
        <label className={`${label} sm:col-span-2`}>File (up to 3 MiB)
          <input className={inputClass} type="file" name="file" required />
        </label>
        <label className="flex items-start gap-2 text-sm text-ink-muted sm:col-span-2">
          <input className="mt-1" type="checkbox" name="synthetic" required />
          This file contains no real sponsor data. Exhibits and datasets must use synthetic data only.
        </label>
        <div><button className={buttonClass} type="submit">Upload draft</button></div>
      </form>
    </section>
  );
}

function RegistrationLock({ lock }: { lock: KickoffData["lock"] }) {
  if (!lock) return null;
  return (
    <section className={cardClass}>
      <h2 className={heading}>Registration lock</h2>
      <p className="mb-2 text-sm text-ink-muted">{lock.locked_at ? `Locked ${formatEasternTime(lock.locked_at)}` : "Kickoff lock has not been applied."}</p>
      <p className="mb-3 text-sm text-ink-muted">
        <strong className="text-ross-navy">{lock.registered_count}</strong> registered, not locked
        {" · "}<strong className="text-ross-navy">{lock.locked_count}</strong> locked
      </p>
      {(!lock.locked_at || lock.registered_count > 0) && (
        <form className="space-y-3" action={action} method="post">
          <input type="hidden" name="operation" value="lock" />
          <p className="text-sm text-ink-muted">
            Closes registration and roster changes and locks all registered teams. Forming and pending teams are not confirmed. Use the existing organizer review tools for exceptions.
          </p>
          <label className={label}>Audit reason
            <input className={inputClass} name="reason" maxLength={500} required />
          </label>
          <label className="flex items-center gap-2 text-sm text-ink-muted">
            <input type="checkbox" name="confirm" required /> Confirm registration and roster lock
          </label>
          <button className={buttonClass} type="submit">Lock registration</button>
        </form>
      )}
    </section>
  );
}

function MaterialRow({ material, now }: { material: Material; now: number }) {
  const released = material.state === "approved" && Date.parse(material.release_at!) <= now;
  const status = material.state === "approved" ? released ? "Released" : "Scheduled"
    : material.state === "archived" ? "Archived" : "Draft";
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="break-words font-semibold text-ross-navy">{material.title} · v{material.version}</h3>
        <Badge>{status}</Badge>
      </div>
      <p className="break-words text-xs text-ink-muted">
        {MATERIAL_KINDS[material.kind]} · {AUDIENCES[material.audience]} · {material.filename}
      </p>
      <p className="text-xs text-ink-muted">
        Uploaded {formatEasternTime(material.uploaded_at)}
        {material.release_at && ` · ${released ? "Released" : "Release time"} ${formatEasternTime(material.release_at)}`}
      </p>
      {material.update_note && <p className="whitespace-pre-line break-words text-sm text-ink-muted">{material.update_note}</p>}
      {material.state !== "archived" && <div className="flex flex-wrap gap-2">
        <form className="flex flex-wrap items-end gap-2" action={action} method="post">
          <input type="hidden" name="id" value={material.id} />
          {!released && <button className={buttonClass} name="operation" value="publish" type="submit"
            aria-label={`Publish ${material.title} now`}>Publish now</button>}
          <button className={secondaryButtonClass} name="operation" value="archive" type="submit"
            aria-label={`Archive ${material.title}`}>Archive</button>
        </form>
        {!released && <form className="flex flex-wrap items-end gap-2" action={action} method="post">
          <input type="hidden" name="id" value={material.id} />
          <label className={label}>Release date and time (ET)
            <input className={inputClass} type="datetime-local" name="release_at" required />
          </label>
          <button className={secondaryButtonClass} name="operation" value="schedule" type="submit"
            aria-label={`Schedule ${material.title}`}>{status === "Scheduled" ? "Reschedule" : "Schedule"}</button>
        </form>}
      </div>}
    </li>
  );
}

function OnboardingForm({ draft, live, scheduledAt, provisioning }: {
  draft: KickoffData["onboarding_draft"];
  live: KickoffData["onboarding"];
  scheduledAt: KickoffData["onboarding_scheduled_at"];
  provisioning: KickoffData["provisioning"];
}) {
  return (
    <section className={cardClass}>
      <h2 className={heading}>Access Devin</h2>
      <p className="mb-3 text-sm text-ink-muted">Save a draft, then release it to confirmed teams when competition starts. Cognition manages provisioning and credits manually.</p>
      <p className="mb-4 text-sm text-ink-muted">
        {live?.release_at ? `Live since ${formatEasternTime(live.release_at)}` : "Not released"}
        {scheduledAt && ` · Scheduled for ${formatEasternTime(scheduledAt)}`}
      </p>
      <form className="space-y-3" action={action} method="post">
        <input type="hidden" name="operation" value="onboarding" />
        <label className={label}>Access instructions
          <textarea className={inputClass} rows={3} name="instructions" maxLength={4000} defaultValue={draft?.instructions} required />
        </label>
        <label className={label}>Access link (HTTPS)
          <input className={inputClass} type="url" name="access_url" maxLength={2000} defaultValue={draft?.access_url} required />
        </label>
        <label className={label}>Acceptable use
          <textarea className={inputClass} rows={3} name="acceptable_use" maxLength={4000} defaultValue={draft?.acceptable_use} required />
        </label>
        <label className={label}>Office hours (optional)
          <textarea className={inputClass} rows={2} name="office_hours" maxLength={2000} defaultValue={draft?.office_hours} />
        </label>
        <label className={label}>Office hours link (optional, HTTPS)
          <input className={inputClass} type="url" name="office_hours_url" maxLength={2000} defaultValue={draft?.office_hours_url ?? ""} />
        </label>
        <button className={buttonClass} type="submit">Save Devin draft</button>
      </form>
      {draft && <div className="mt-4 space-y-2 border-t border-surface-border pt-4">
        <form className="flex flex-wrap gap-2" action={action} method="post">
          <button className={buttonClass} name="operation" value="devin_publish" type="submit">Release Devin access now</button>
          {(live || scheduledAt) && <button className={secondaryButtonClass} name="operation" value="devin_withdraw" type="submit">Withdraw Devin release</button>}
        </form>
        <form className="flex flex-wrap items-end gap-2" action={action} method="post">
          <label className={label}>Devin release date and time (ET)
            <input className={inputClass} type="datetime-local" name="release_at" required />
          </label>
          <button className={secondaryButtonClass} name="operation" value="devin_schedule" type="submit">Schedule Devin access</button>
        </form>
      </div>}
      <div className="mt-4 border-t border-surface-border pt-4">
        <h3 className="mb-2 font-bold text-ross-navy">Participant provisioning</h3>
        <p className="mb-3 text-sm text-ink-muted">Track status for confirmed participants. After release, students see only their own status.</p>
        {provisioning?.length ? <ul className="divide-y divide-surface-border">
          {provisioning.map((member) => <li className="py-2" key={member.id}>
            <form action={action} method="post" className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={member.id} />
              <label className={`${label} flex-1`}>{member.name || "Team member"} · {formatTeamNumber(member.team_number)}
                <select name="status" defaultValue={member.status} className={inputClass}>
                  {Object.entries(DEVIN_STATUSES).map(([id, title]) => <option value={id} key={id}>{title}</option>)}
                </select>
              </label>
              <button className={secondaryButtonClass} name="operation" value="devin_status" type="submit"
                aria-label={`Save Devin status for ${member.name || "team member"}`}>Save status</button>
            </form>
          </li>)}
        </ul> : <p className="text-sm text-ink-muted">No confirmed participants.</p>}
      </div>
    </section>
  );
}

export default async function KickoffPage({ searchParams }: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  if (!kickoffEnabled()) notFound();
  const { ctx } = await requireOrganizer();
  const [data, github, query] = await Promise.all([
    loadKickoff(ctx, true).catch(() => null), loadGithubBranchesManage(ctx).catch(() => null), searchParams,
  ]);
  const now = Date.now();

  return (
    <>
      <PageTitle title="Kickoff operations">Lock registration, release materials by audience, and manage Devin onboarding.</PageTitle>
      {query.error && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">
        {Object.hasOwn(errors, query.error) ? errors[query.error] : errors.save}
      </p>}
      {query.saved && !query.error && <p role="status" className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Kickoff changes saved.</p>}
      {!data ? <p role="alert" className={cardClass}>Kickoff operations are unavailable right now. Please try again later.</p> : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <UploadForm />
            <section className={cardClass}>
              <h2 className={heading}>Material versions</h2>
              {data.materials.length ? <ul className="divide-y divide-surface-border">
                {data.materials.map((material) => <MaterialRow key={material.id} material={material} now={now} />)}
              </ul> : <p className="text-sm text-ink-muted">No material versions have been uploaded.</p>}
            </section>
          </div>
          <div className="space-y-4">
            <RegistrationLock lock={data.lock} />
            <OnboardingForm draft={data.onboarding_draft} live={data.onboarding}
              scheduledAt={data.onboarding_scheduled_at} provisioning={data.provisioning} />
            <section className={cardClass}>
              <h2 className={heading}>Finalist material access</h2>
              <p className="mb-3 text-sm text-ink-muted">Grant or revoke access for a confirmed team using the approved finalist list. This does not announce finalists.</p>
              {data.finalist_teams?.length ? <ul className="space-y-3">
                {data.finalist_teams.map((team) => <li key={team.id}>
                  <details className="rounded-md border border-surface-border p-3">
                    <summary className="cursor-pointer text-sm font-semibold text-ross-navy">
                      {formatTeamNumber(team.team_number)} · {team.name} · {team.finalist ? "Access granted" : "No access"}
                    </summary>
                    <form action={action} method="post" className="mt-3 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="id" value={team.id} />
                      <input type="hidden" name="enabled" value={String(!team.finalist)} />
                      <label className={label}>Audit reason
                        <input className={inputClass} name="reason" maxLength={500} required />
                      </label>
                      <button className={secondaryButtonClass} name="operation" value="finalist" type="submit">
                        {team.finalist ? "Revoke access" : "Grant access"}
                      </button>
                    </form>
                  </details>
                </li>)}
              </ul> : <p className="text-sm text-ink-muted">No confirmed teams.</p>}
            </section>
          </div>
        </div>
      )}
      <GithubBranches data={github} />
    </>
  );
}
