import Link from "next/link";
import { RoundHeading, roundButton, roundCard, roundField, roundLink } from "@/components/round1/ui";
import type { CloseoutSettings, CloseoutState, CloseoutTeam, HandoffItem, ShowcaseEntry } from "@/lib/closeout/model";
import { closeoutPage } from "@/lib/closeout/server";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import { formatEasternTime } from "@/lib/teams/status";
import { CloseoutForm } from "./form";

const sectionTitle = "text-xl font-bold text-ross-navy";
const labelStyle = "block text-sm font-semibold text-ross-navy";
const descriptionStyle = "my-2 text-sm leading-relaxed text-ink-muted";
const columns = "grid gap-3 sm:grid-cols-2";

function Field({ label, name, value, type = "text", maxLength, required, placeholder }: {
  label: string; name: string; value?: string | number | null; type?: string;
  maxLength?: number; required?: boolean; placeholder?: string;
}) {
  return <label className={labelStyle}>{label}
    <input className={roundField} name={name} type={type} defaultValue={value ?? ""} placeholder={placeholder}
      min={type === "number" ? 0 : undefined} maxLength={maxLength} required={required} />
  </label>;
}

function Notes({ label, name, value, maxLength }: { label: string; name: string; value?: string; maxLength: number }) {
  return <label className={labelStyle}>{label}
    <textarea className={roundField} name={name} defaultValue={value ?? ""} maxLength={maxLength} rows={2} />
  </label>;
}

function Check({ label, name, value }: { label: string; name: string; value?: boolean }) {
  return <label className="flex items-center gap-2 text-sm font-semibold text-ross-navy">
    <input className="size-4 shrink-0 accent-ross-navy" type="checkbox" name={name} defaultChecked={value} />
    {label}
  </label>;
}

function SettingsForm({ settings }: { settings: CloseoutSettings | null }) {
  return <section className={roundCard}>
    <h2 className={sectionTitle}>Publication &amp; survey settings</h2>
    <p className={descriptionStyle}>Control the participant survey, event recap, and showcase independently.</p>
    <CloseoutForm action="save_settings">
      <Field name="survey_url" label="Participant survey URL" type="url" value={settings?.survey_url} maxLength={2000} />
      <Check name="survey_published" label="Publish participant survey" value={settings?.survey_published} />
      <Notes name="recap_summary" label="Post-event recap" value={settings?.recap_summary} maxLength={8000} />
      <div className={columns}>
        <Check name="recap_published" label="Publish recap" value={settings?.recap_published} />
        <Check name="showcase_published" label="Publish public showcase" value={settings?.showcase_published} />
      </div>
      <div className="space-y-3 border-t border-surface-border pt-3">
        <h3 className="font-bold text-ross-navy">Retention &amp; organizer handover settings</h3>
        <Notes name="retention_policy_summary" label="Retention policy summary"
          value={settings?.retention_policy_summary} maxLength={4000} />
        <div className={columns}>
          <Field name="pii_retention_until" label="PII retention target (ISO date and time with offset)"
            value={settings?.pii_retention_until} placeholder="2027-05-31T17:00:00-04:00" />
          <Field name="handover_owner" label="Handover owner" value={settings?.handover_owner} maxLength={200} />
        </div>
        <Notes name="handover_notes" label="Handover notes" value={settings?.handover_notes} maxLength={4000} />
      </div>
      <button className={roundButton}>Save closeout settings</button>
    </CloseoutForm>
  </section>;
}

function TeamPanel({ team, children }: { team: CloseoutTeam; children: React.ReactNode }) {
  return <details className="rounded-lg border border-surface-border bg-surface-muted">
    <summary className="cursor-pointer px-4 py-3 font-semibold text-ross-navy">
      {formatTeamNumber(team.team_number)} · {team.team_name}
    </summary>
    <div className="border-t border-surface-border p-4">{children}</div>
  </details>;
}

function HandoffForm({ team, item }: { team: CloseoutTeam; item?: HandoffItem }) {
  return <TeamPanel team={team}>
    <CloseoutForm action="upsert_handoff">
      <input type="hidden" name="team" value={team.id} />
      <div className={columns}>
        <div className="space-y-2">
          <Check name="team_consent_verified" label="Team consent verified" value={item?.team_consent_verified} />
          <Notes name="team_consent_note" label="Consent note" value={item?.team_consent_note} maxLength={2000} />
        </div>
        <div className="space-y-2">
          <Check name="security_review_passed" label="Security review passed" value={item?.security_review_passed} />
          <Notes name="security_review_note" label="Security review note" value={item?.security_review_note} maxLength={2000} />
        </div>
      </div>
      <Check name="agreement_scope_verified" label="Agreement scope verified" value={item?.agreement_scope_verified} />
      <div className={columns}>
        <div className="space-y-2 rounded-lg border border-surface-border bg-white p-3">
          <h3 className="font-bold text-ross-navy">Sponsor repo access</h3>
          <Check name="sponsor_repo_access_approved" label="Approve sponsor repo access" value={item?.sponsor_repo_access_approved} />
          <label className={labelStyle}>Sponsor access scope
            <select name="sponsor_repo_access_scope" className={roundField} defaultValue={item?.sponsor_repo_access_scope ?? "none"}>
              <option value="none">None</option><option value="sponsor_read_only">Sponsor read-only</option>
              <option value="club_mediated_handoff">Club-mediated handoff</option>
            </select>
          </label>
          <Check key={`${item?.sponsor_repo_access_scope ?? "none"}:${item?.sponsor_access_granted_at ?? ""}`}
            name="sponsor_access_granted" label="Record access already granted outside the platform"
            value={Boolean(item?.sponsor_access_granted_at)} />
          {item?.sponsor_access_granted_at && <p className={descriptionStyle}>
            Recorded {formatEasternTime(item.sponsor_access_granted_at)}.
          </p>}
        </div>
        <div className="space-y-2 rounded-lg border border-surface-border bg-white p-3">
          <h3 className="font-bold text-ross-navy">Public repo visibility</h3>
          <Check name="public_repo_visibility_approved" label="Approve public repo visibility" value={item?.public_repo_visibility_approved} />
          <Field name="public_repo_url" label="Public repository URL" type="url" maxLength={2000} value={item?.public_repo_url} />
        </div>
      </div>
      <Notes name="handoff_notes" label="Handoff notes (no personal information)" value={item?.handoff_notes} maxLength={2000} />
      <button className={roundButton}>Save handoff checklist</button>
    </CloseoutForm>
  </TeamPanel>;
}

function ShowcaseForm({ team, entry }: { team: CloseoutTeam; entry?: ShowcaseEntry }) {
  return <TeamPanel team={team}>
    <CloseoutForm action="upsert_showcase">
      <input type="hidden" name="team" value={team.id} />
      <div className={columns}>
        <Field name="product_title" label="Product title" value={entry?.product_title} maxLength={160} />
        <Field name="award_label" label="Award label" value={entry?.award_label} maxLength={120} />
      </div>
      <Notes name="approved_summary" label="Approved public summary" value={entry?.approved_summary} maxLength={4000} />
      <div className={columns}>
        <Field name="walkthrough_url" label="Public walkthrough URL" type="url" value={entry?.walkthrough_url} maxLength={2000} />
        <Field name="demo_url" label="Public demo URL" type="url" value={entry?.demo_url} maxLength={2000} />
        <Field name="public_repo_url" label="Public repository URL" type="url" value={entry?.public_repo_url} maxLength={2000} />
        <Field name="display_order" label="Display order" type="number" value={entry?.display_order ?? 0} required />
      </div>
      <div className={columns}>
        <Check name="team_consented" label="Team consented to this public entry" value={entry?.team_consented} />
        <Check name="organizer_approved" label="Organizer approved for publication" value={entry?.organizer_approved} />
      </div>
      <button className={roundButton}>Save showcase entry</button>
    </CloseoutForm>
  </TeamPanel>;
}

function Archive({ state }: { state: CloseoutState }) {
  const { settings, rollover_events, audit_summary } = state;
  return <section className={roundCard}>
    <h2 className={sectionTitle}>Retention, archive, exports &amp; next-year rollover</h2>
    <p className={descriptionStyle}>
      Set a retention target with university guidance. Purge private data in the approved systems first;
      recording the purge here is an attestation and does not delete data.
    </p>
    <div className="grid gap-4 md:grid-cols-2">
      <div className="rounded-lg border border-surface-border p-4">
        <h3 className="font-bold text-ross-navy">Record PII purge</h3>
        <p className={descriptionStyle}>{settings?.pii_purged_at
          ? `Last recorded ${formatEasternTime(settings.pii_purged_at)}.` : "No purge recorded."}</p>
        <CloseoutForm action="record_pii_purge">
          <Field label="Purge attestation (no personal information)" name="note" maxLength={2000} required />
          <button className={roundButton}>Record PII purge</button>
        </CloseoutForm>
      </div>
      <div className="rounded-lg border border-surface-border p-4">
        <h3 className="font-bold text-ross-navy">Archive event</h3>
        <p className={descriptionStyle}>{settings?.event_archived_at
          ? `Archived ${formatEasternTime(settings.event_archived_at)}.` : "Archiving closes registration and retains approved closeout history."}</p>
        {!settings?.event_archived_at && <CloseoutForm action="archive_event">
          <Field label="Archive reason" name="note" maxLength={2000} required />
          <button className={roundButton}>Archive event</button>
        </CloseoutForm>}
      </div>
    </div>
    <div className="mt-4 rounded-lg bg-ross-maize-tint/50 p-4">
      <h3 className="font-bold text-ross-navy">Audited organizer exports</h3>
      <p className={descriptionStyle}>Operational records omit personal information, private links, and free-text notes.</p>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <Link className={roundLink} href="/api/closeout/organizer?export=handoff_csv" prefetch={false} download>
          Download handoff CSV
        </Link>
        <Link className={roundLink} href="/api/closeout/organizer?export=archive_json" prefetch={false} download>
          Download operational archive JSON
        </Link>
      </div>
    </div>
    <div className="mt-4 space-y-2">
      <h3 className="font-bold text-ross-navy">Next-year event</h3>
      <p className={descriptionStyle}>
        Creates an unpublished draft using reusable event configuration. Teams, student data, submissions and scores are not copied.
      </p>
      <CloseoutForm action="create_next_year_event">
        <div className={columns}>
          <Field name="slug" label="Next event slug" placeholder="ross-tech-club-2028" maxLength={80} required />
          <Field name="name" label="Next event name" maxLength={160} required />
        </div>
        <button className={roundButton}>Create next-year draft</button>
      </CloseoutForm>
      {rollover_events.length > 0 && <ul className="text-sm text-ink-muted">
        {rollover_events.map((event) => <li key={event.slug}>{event.name} · {event.slug} · {event.status}</li>)}
      </ul>}
    </div>
    {audit_summary.length > 0 && <details className="mt-4 text-sm text-ink-muted">
      <summary className="cursor-pointer font-semibold text-ross-navy">Recent closeout activity</summary>
      <ul className="mt-2 space-y-1">
        {audit_summary.map(({ action, created_at }, index) =>
          <li key={index}>{action.replace("closeout.", "").replaceAll("_", " ")} · {formatEasternTime(created_at)}</li>)}
      </ul>
    </details>}
  </section>;
}

export default async function OrganizerCloseoutPage() {
  const { db, scope } = await closeoutPage();
  const { data, error } = await db.rpc("closeout_organizer_state", scope);
  const state = error ? null : data as CloseoutState | null;
  const finalists = state?.teams.filter((team) => team.showcase_eligible) ?? [];

  return <main id="main-content" className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
    <RoundHeading eyebrow="R5 · Event operations" title="Closeout & sponsor handoff">
      Publish the event recap, record the sponsor handoff, and prepare a clean start for next year.
    </RoundHeading>
    {!state ? <p role="alert" className={roundCard}>Could not load closeout records. Try again later.</p> : <div className="space-y-5">
      <SettingsForm settings={state.settings} />
      <section className={roundCard}>
        <h2 className={sectionTitle}>Sponsor handoff &amp; repo visibility checklist</h2>
        <p className={descriptionStyle}>
          This checklist records decisions only. Repositories are never auto-transferred and participant contact information
          is never shared with sponsors. Verify the agreement and record sponsor access and public visibility separately.
        </p>
        <div className="space-y-2">
          {finalists.map((team) => <HandoffForm key={team.id} team={team}
            item={state.handoff_items.find((item) => item.team_id === team.id)} />)}
          {finalists.length === 0 && <p className={descriptionStyle}>No eligible finalist or award-winning teams yet.</p>}
        </div>
      </section>
      <section className={roundCard}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className={sectionTitle}>Consented showcase manager</h2>
          <Link className={`text-sm ${roundLink}`} href="/showcase">View public showcase</Link>
        </div>
        <p className={descriptionStyle}>
          Publish only approved public material. A repository link must match the separately approved public repository URL.
        </p>
        <div className="space-y-2">
          {finalists.map((team) => <ShowcaseForm key={team.id} team={team}
            entry={state.showcase_entries.find((entry) => entry.team_id === team.id)} />)}
          {finalists.length === 0 && <p className={descriptionStyle}>No eligible products to showcase yet.</p>}
        </div>
      </section>
      <Archive state={state} />
    </div>}
  </main>;
}
