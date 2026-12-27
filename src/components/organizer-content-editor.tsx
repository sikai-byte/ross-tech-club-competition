"use client";

import Link from "next/link";
import { ArrowUpRight, ChevronRight, ClipboardList, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { audienceLabels, sponsorTierLabels, statusLabels } from "@/lib/content/labels";
import type { OrganizerEventContent } from "@/lib/content/public-content";
import type { PublicationStatus } from "@/lib/domain/types";

const tabs = {
  event: "Event & Prizes",
  milestones: "Milestones",
  sponsors: "Sponsors",
  faqs: "FAQs",
  announcements: "Announcements",
} as const;

type Tab = keyof typeof tabs;
type ItemTab = Exclude<Tab, "event">;
type Item = OrganizerEventContent[ItemTab][number];
type Feedback = { kind: "success" | "error"; message: string; fieldErrors?: Record<string, string> };
type Field = {
  key: string;
  label: string;
  hint?: string;
  type?: "textarea" | "number" | "url" | "checkbox" | "timestamp";
  min?: number;
  options?: Record<string, string>;
  required?: boolean;
};

const eventFields: Field[] = [
  { key: "name", label: "Event name", required: true },
  { key: "termLabel", label: "Term label", required: true },
  { key: "tagline", label: "Headline", required: true },
  { key: "prizeCopy", label: "Prize wording", required: true },
  { key: "heroSummary", label: "Overview", type: "textarea", required: true },
  { key: "maizepagesUrl", label: "MaizePages URL", type: "url" },
  { key: "contactEmails", label: "Organizer contact emails", hint: "Separate multiple addresses with commas.", required: true },
];

const sortField: Field = { key: "sortOrder", label: "Sort order", type: "number", hint: "Lower numbers appear first." };
const dateHint = "Use an ET offset, e.g. 2027-01-15T13:00:00-05:00 in winter (−04:00 in summer).";
const registrationFields: Field[] = [
  { key: "registrationEnabled", label: "Enable registration", type: "checkbox" },
  { key: "waitlistEnabled", label: "Enable waitlist", type: "checkbox" },
  { key: "registrationOpenAt", label: "Registration opens (ET)", type: "timestamp", hint: dateHint },
  { key: "registrationCloseAt", label: "Registration cutoff (ET)", type: "timestamp", hint: dateHint },
  { key: "maxRegisteredParticipants", label: "Maximum registered participants", type: "number", min: 1, hint: "Leave blank for no cap." },
];
const registrationWindowFields = ["registrationEnabled", "registrationOpenAt", "registrationCloseAt"];

const easternTime = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Detroit", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZoneName: "longOffset",
});

function formatEasternTimestamp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const parts = Object.fromEntries(easternTime.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${parts.timeZoneName?.replace("GMT", "")}`;
}

const itemFields: Record<ItemTab, Field[]> = {
  milestones: [
    { key: "title", label: "Milestone name", required: true },
    { key: "displayLabel", label: "Public date and time (ET)", required: true },
    { key: "startsAt", label: "Starts at", hint: dateHint },
    { key: "endsAt", label: "Ends at", hint: dateHint },
    { key: "location", label: "Location" },
    { key: "externalUrl", label: "Event link", type: "url" },
    sortField,
  ],
  sponsors: [
    { key: "name", label: "Sponsor name", required: true },
    { key: "tier", label: "Recognition tier", options: sponsorTierLabels, required: true },
    { key: "recognitionCopy", label: "Public recognition", type: "textarea", required: true },
    { key: "websiteUrl", label: "Website URL", type: "url" },
    { key: "logoAssetPath", label: "Logo URL or site path", hint: "Use a public HTTP(S) URL or an existing site path starting with /." },
    sortField,
  ],
  faqs: [
    { key: "question", label: "Question", required: true },
    { key: "answer", label: "Answer", type: "textarea", required: true },
    sortField,
  ],
  announcements: [
    { key: "title", label: "Title", required: true },
    { key: "audience", label: "Audience", options: audienceLabels, required: true },
    { key: "body", label: "Announcement", type: "textarea", required: true },
  ],
};

const singular: Record<ItemTab, string> = {
  milestones: "milestone", sponsors: "sponsor", faqs: "FAQ", announcements: "announcement",
};

function titleFor(item: Item) {
  if ("title" in item) return item.title;
  if ("name" in item) return item.name;
  return item.question;
}

function StatusPill({ status }: { status: PublicationStatus }) {
  const color = status === "approved" ? "bg-emerald-50 text-emerald-800"
    : status === "draft" ? "bg-ross-maize-tint text-ross-navy" : "bg-slate-100 text-slate-700";
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}>{statusLabels[status]}</span>;
}

function EditorFields({ fields, values, errors, prefix = "", disabledFields = [] }: {
  fields: Field[];
  values: Record<string, unknown>;
  errors?: Record<string, string>;
  prefix?: string;
  disabledFields?: string[];
}) {
  const inputStyle = "mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-ross-navy outline-offset-2 focus-visible:outline-2 focus-visible:outline-ross-maize";
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map(({ key, label, hint, type, options, required, min }) => {
        const disabled = disabledFields.includes(key);
        const raw = values[key];
        const value = type === "timestamp" && typeof raw === "string" ? formatEasternTimestamp(raw)
          : Array.isArray(raw) ? raw.join(", ") : String(raw ?? (type === "number" && min === undefined ? 0 : ""));
        const error = errors?.[prefix + key] ?? Object.entries(errors ?? {}).find(([path]) => path.startsWith(prefix + key + "."))?.[1];
        const describedBy = [disabled && "registration-locked", hint && !disabled && `${key}-hint`, error && `${key}-error`].filter(Boolean).join(" ") || undefined;
        const props = { id: key, name: key, required, disabled, className: inputStyle, "aria-describedby": describedBy, "aria-invalid": Boolean(error) };
        return (
          <div key={key} className={type === "textarea" ? "sm:col-span-2" : ""}>
            {type === "checkbox" ? (
              <label htmlFor={key} className={`flex items-center gap-3 rounded-md border border-slate-300 p-3 text-sm font-semibold text-ross-navy ${disabled ? "" : "cursor-pointer"}`}>
                <input {...props} type="checkbox" defaultChecked={raw === true} className="h-5 w-5 accent-ross-navy" />
                {label}
              </label>
            ) : (
              <label htmlFor={key} className="text-sm font-semibold text-ross-navy">{label}</label>
            )}
            {type === "checkbox" ? null
              : type === "textarea" ? <textarea {...props} defaultValue={value} rows={3} />
              : options ? (
                <select {...props} defaultValue={value || Object.keys(options)[0]}>
                  {Object.entries(options).map(([option, text]) => <option key={option} value={option}>{text}</option>)}
                </select>
              ) : <input {...props} type={type === "timestamp" ? "text" : type ?? "text"} min={min} defaultValue={value} />}
            {hint && !disabled && <p id={`${key}-hint`} className="mt-1 text-xs text-ink-muted">{hint}</p>}
            {error && <p id={`${key}-error`} className="mt-1 text-sm text-red-800">{error}</p>}
          </div>
        );
      })}
    </div>
  );
}

const primaryButton = "rounded-md bg-ross-maize px-4 py-2.5 text-sm font-bold text-ross-navy hover:bg-amber-300 disabled:opacity-50";
const secondaryButton = "rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-ross-navy hover:bg-surface-muted disabled:opacity-50";

export function OrganizerContentEditor({ initialContent, preview }: {
  initialContent: OrganizerEventContent;
  preview: boolean;
}) {
  const [content, setContent] = useState(initialContent);
  const [tab, setTab] = useState<Tab>("event");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);

  const items = tab === "event" ? [] : content[tab];
  const selected = items.find((item) => item.id === selectedId);
  const eventValues = { ...content.event, ...content.eventDraft };
  const registrationLocked = Boolean(content.kickoffLockedAt);
  const registrationValues = registrationLocked ? {
    ...eventValues,
    registrationEnabled: content.event.registrationEnabled,
    registrationOpenAt: content.event.registrationOpenAt,
    registrationCloseAt: content.event.registrationCloseAt,
  } : eventValues;

  function openTab(next: Tab) {
    setTab(next);
    setSelectedId(next === "event" ? null : content[next][0]?.id ?? null);
    setFeedback(null);
  }

  async function mutate(path: string, method: string, message: string, body?: unknown) {
    if (preview || busy) return;
    setFeedback(null);
    setBusy(true);
    let saved = false;
    try {
      const response = await fetch(`/api/organizer/content${path}`, {
        method,
        ...(body === undefined ? {} : {
          headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setFeedback({ kind: "error", message: result.error ?? "Unable to save.", fieldErrors: result.fieldErrors });
        return;
      }
      saved = true;
      const refreshed = await fetch("/api/organizer/content", { cache: "no-store" });
      if (!refreshed.ok) throw new Error("Unable to refresh editor.");
      const bundle: OrganizerEventContent = await refreshed.json();
      setContent(bundle);
      if (method === "POST") setSelectedId(result.id);
      if (method === "DELETE" && tab !== "event") setSelectedId(bundle[tab][0]?.id ?? null);
      setFeedback({ kind: "success", message });
    } catch {
      setFeedback({
        kind: "error",
        message: saved ? "The change was saved, but the editor could not reload. Refresh the page."
          : "Could not confirm the change. Reload before trying again.",
      });
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const action = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value ?? "draft";
    if (tab === "event") {
      const copy = Object.fromEntries(eventFields.map(({ key }) => [
        key, key === "contactEmails"
          ? String(formData.get(key)).split(",").map((entry) => entry.trim()).filter(Boolean)
          : formData.get(key),
      ]));
      const capacity = formData.get("maxRegisteredParticipants");
      void mutate("/event", "PATCH", action === "publish" ? "Event settings published." : "Event draft saved. Live settings are unchanged.", {
        action,
        copy: {
          ...copy,
          ...(!registrationLocked ? {
            registrationEnabled: formData.has("registrationEnabled"),
            registrationOpenAt: formData.get("registrationOpenAt"),
            registrationCloseAt: formData.get("registrationCloseAt"),
          } : {}),
          waitlistEnabled: formData.has("waitlistEnabled"),
          maxRegisteredParticipants: capacity === "" ? null : Number(capacity),
        },
      });
    } else {
      const item = Object.fromEntries(itemFields[tab].map(({ key, type }) => [
        key, type === "number" ? Number(formData.get(key)) : formData.get(key),
      ]));
      void mutate(selected ? `/${tab}/${selected.id}` : `/${tab}`, selected ? "PATCH" : "POST",
        action === "approved" ? "Published." : action === "archived" ? "Archived." : "Draft saved.",
        { ...item, publicationStatus: action === "draft" ? "draft" : action });
    }
  }

  return (
    <main id="main-content" className="min-h-screen bg-surface-muted pb-12">
      <header className="border-b-4 border-ross-maize bg-ross-navy text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-5 px-4 py-8 sm:px-6 lg:px-8">
          <div>
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-ross-maize">
              <ClipboardList size={16} aria-hidden="true" /> Ross Tech Club · Organizer workspace
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Public content editor</h1>
            <p className="mt-2 max-w-lg text-sm text-slate-200">Manage competition details and decide what appears on the public site.</p>
          </div>
          <div className="flex h-fit flex-wrap gap-2">
            <Link href="/organizer" className="inline-flex items-center rounded-md border border-white/40 px-4 py-2 text-sm font-semibold hover:bg-white/10">
              Organizer dashboard
            </Link>
            <Link href="/" className="inline-flex items-center gap-2 rounded-md border border-white/40 px-4 py-2 text-sm font-semibold hover:bg-white/10">
              View public site <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {preview && (
          <p className="mt-5 rounded-md border border-amber-200 bg-ross-maize-tint px-4 py-3 text-sm text-ross-navy">
            <strong>Local preview:</strong> sample content only. Changes cannot be saved or published.
          </p>
        )}

        <nav aria-label="Content sections" className="my-5 flex flex-wrap gap-2">
          {(Object.entries(tabs) as [Tab, string][]).map(([key, label]) => (
            <button key={key} type="button" aria-current={key === tab ? "page" : undefined} disabled={busy}
              onClick={() => openTab(key)}
              className={`rounded-md border px-3 py-2 text-sm font-semibold ${key === tab
                ? "border-ross-navy bg-ross-navy text-white" : "border-surface-border bg-white text-ross-navy hover:border-ross-navy"}`}>
              {label}
            </button>
          ))}
        </nav>

        <div className={tab === "event" ? "" : "grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"}>
          {tab !== "event" && (
            <aside aria-label={tabs[tab]} className="min-w-0 rounded-xl border border-surface-border bg-white p-4 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-bold text-ross-navy">{tabs[tab]} <span className="text-sm font-normal text-ink-muted">· {items.length}</span></h2>
                <button type="button" className={secondaryButton} disabled={busy} onClick={() => { setSelectedId(null); setFeedback(null); }}>
                  <Plus size={15} className="mr-1 inline" aria-hidden="true" /> Add {singular[tab]}
                </button>
              </div>
              {items.length === 0 ? <p className="mt-4 text-sm text-ink-muted">No entries yet. Add one to get started.</p>
                : <ul className="mt-4 space-y-2">
                  {items.map((item) => (
                    <li key={item.id}>
                      <button type="button" disabled={busy} aria-pressed={item.id === selectedId}
                        onClick={() => { setSelectedId(item.id); setFeedback(null); }}
                        className={`flex w-full items-center gap-2 rounded-lg border px-3 py-3 text-left text-sm ${item.id === selectedId
                          ? "border-ross-navy bg-surface-muted" : "border-surface-border hover:bg-surface-muted"}`}>
                        <span className="min-w-0 flex-1 break-words font-semibold text-ross-navy">{titleFor(item)}</span>
                        <StatusPill status={item.publicationStatus} />
                        <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-ink-muted" />
                      </button>
                    </li>
                  ))}
                </ul>}
            </aside>
          )}

          <form key={`${tab}-${selectedId ?? "new"}`} onSubmit={save} className="min-w-0 rounded-xl border border-surface-border bg-white p-5 shadow-card sm:p-7">
            <div className="mb-5 border-b border-surface-border pb-5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl font-bold text-ross-navy">{tab === "event" ? tabs.event : selected ? titleFor(selected) : `New ${singular[tab]}`}</h2>
                {(tab === "event" || selected) && <StatusPill status={tab === "event"
                  ? (content.eventDraft ? "draft" : content.event.status === "published" ? "approved" : content.event.status)
                  : selected!.publicationStatus} />}
              </div>
              <p className="mt-2 text-sm text-ink-muted">{tab === "event"
                ? "Save a draft to keep live content and settings unchanged. Publish to apply your changes."
                : tab === "announcements" ? "Only published announcements with the Public audience are shown on the public site."
                : "Only published entries appear on the public site. Moving a published entry to draft or archive hides it."}</p>
            </div>
            <fieldset disabled={busy}>
              {tab === "event" ? (
                <>
                  <EditorFields fields={eventFields} values={eventValues} errors={feedback?.fieldErrors} prefix="copy." />
                  <section aria-labelledby="registration-settings" className="mt-6 border-t border-surface-border pt-5">
                    <h3 id="registration-settings" className="font-bold text-ross-navy">Registration &amp; Capacity</h3>
                    {registrationLocked
                      ? <p id="registration-locked" className="mb-4 mt-1 text-sm text-ink-muted">Locked at kickoff. The registration window and open setting cannot be changed.</p>
                      : <p className="mb-4 mt-1 text-sm text-ink-muted">Published settings apply to the competition. Leave dates blank for an open-ended window.</p>}
                    <EditorFields key={String(registrationLocked)} fields={registrationFields} values={registrationValues}
                      disabledFields={registrationLocked ? registrationWindowFields : []} errors={feedback?.fieldErrors} prefix="copy." />
                  </section>
                </>
              ) : <EditorFields fields={itemFields[tab]} values={{ ...selected }} errors={feedback?.fieldErrors} />}
              <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-surface-border pt-5">
                <button type="submit" value="draft" className={secondaryButton} disabled={preview}>Save draft</button>
                <button type="submit" value={tab === "event" ? "publish" : "approved"} className={primaryButton} disabled={preview}>Publish</button>
                {tab !== "event" && selected && (
                  <>
                    <button type="submit" value="archived" className={secondaryButton} disabled={preview}>Archive</button>
                    <button type="button" className="px-3 py-2.5 text-sm font-semibold text-red-800 underline underline-offset-4 disabled:opacity-50"
                      disabled={preview} onClick={() => {
                        if (window.confirm(`Permanently delete “${titleFor(selected)}”?`)) {
                          void mutate(`/${tab}/${selected.id}`, "DELETE", "Entry deleted.");
                        }
                      }}>Delete</button>
                  </>
                )}
              </div>
            </fieldset>
            {busy && <p role="status" className="mt-4 text-sm text-ink-muted">Saving…</p>}
            {feedback && <p role={feedback.kind === "error" ? "alert" : "status"}
              className={`mt-4 rounded-md p-3 text-sm ${feedback.kind === "error" ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`}>
              {feedback.message}
            </p>}
          </form>
        </div>
      </div>
    </main>
  );
}
