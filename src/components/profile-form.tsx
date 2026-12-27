"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CV_MAX_BYTES } from "@/lib/config/cv";
import { profileEditSchema, profileUpdateSchema } from "@/lib/domain/profile";
import { MBA_PROGRAM_CATEGORIES, matchesMastersProgram, PROGRAM_CATEGORY_LABELS, ROSS_MASTERS_PROGRAMS } from "@/lib/domain/programs";
import type { UserProfile } from "@/lib/domain/types";

const fieldClass = "mt-1.5 block w-full rounded-md border border-surface-border bg-white px-3 py-2.5 text-sm text-ink";
const labelClass = "block text-sm font-semibold text-ross-navy";

function parseTags(value: FormDataEntryValue | null) {
  return String(value ?? "").split(",").map((tag) => tag.trim()).filter(Boolean);
}

export function ProfileForm({ profile, onboarding, synthetic }: {
  profile: UserProfile;
  onboarding?: boolean;
  synthetic?: boolean;
}) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[] | undefined>>({});
  const [saved, setSaved] = useState(false);
  const [cv, setCv] = useState({ cvFilename: profile.cvFilename, cvUploadedAt: profile.cvUploadedAt });
  const [cvBusy, setCvBusy] = useState(false);
  const [cvError, setCvError] = useState("");
  const blank = onboarding && synthetic;
  const savedMasters = profile.programCategory === "one_year_masters"
    ? ROSS_MASTERS_PROGRAMS.find((name) => matchesMastersProgram(name, profile.programDetail?.trim() ?? null))
    : undefined;
  const canKeepLegacyProgram = !onboarding && !!profile.onboardingCompletedAt &&
    (profile.programCategory === "other_needs_review" || (profile.programCategory === "one_year_masters" && !savedMasters));
  const [programDetail, setProgramDetail] = useState(blank ? "" : profile.programDetail ?? "");
  const [degreeProgram, setDegreeProgram] = useState(() => {
    if (blank) return "";
    return savedMasters ?? MBA_PROGRAM_CATEGORIES.find((category) => category === profile.programCategory) ?? "";
  });
  const namedMasters = ROSS_MASTERS_PROGRAMS.includes(degreeProgram);
  const keepingLegacyProgram = canKeepLegacyProgram && degreeProgram === "";

  function changeDegreeProgram(next: string) {
    if (next !== degreeProgram && (keepingLegacyProgram || (namedMasters && matchesMastersProgram(degreeProgram, programDetail.trim())))) {
      setProgramDetail("");
    }
    setDegreeProgram(next);
  }

  async function uploadCv(file: File) {
    const body = new FormData();
    body.set("file", file);
    const response = await fetch("/api/profile/cv", { method: "POST", body });
    if (!response.ok) throw new Error("CV upload failed");
    setCv(await response.json());
  }

  async function manageCv(method: "GET" | "DELETE") {
    setCvBusy(true);
    setCvError("");
    try {
      const response = await fetch("/api/profile/cv", { method, cache: "no-store" });
      if (!response.ok) throw new Error("CV request failed");
      if (method === "DELETE") setCv({ cvFilename: null, cvUploadedAt: null });
      else window.location.assign((await response.json()).signedUrl);
    } catch {
      setCvError(method === "DELETE" ? "Could not remove your CV. Try again." : "Could not download your CV. Try again.");
    } finally {
      setCvBusy(false);
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    setError("");
    setCvError("");
    setFieldErrors({});
    const form = new FormData(event.currentTarget);
    const file = form.get("cv");
    const selectedCv = file instanceof File && file.name ? file : null;
    if (selectedCv && (!selectedCv.size || selectedCv.size > CV_MAX_BYTES || selectedCv.type !== "application/pdf")) {
      setCvError("Select a PDF no larger than 4 MB.");
      return;
    }
    const graduationYear = form.get("graduationYear");
    const parsed = (keepingLegacyProgram ? profileEditSchema : profileUpdateSchema).safeParse({
      fullName: form.get("fullName"),
      ...(!keepingLegacyProgram && {
        programCategory: namedMasters ? "one_year_masters" : degreeProgram,
        programDetail: namedMasters ? degreeProgram : form.get("programDetail"),
      }),
      graduationYear: graduationYear ? Number(graduationYear) : null,
      priorIndustry: form.get("priorIndustry"),
      targetIndustry: form.get("targetIndustry"),
      experience: form.get("experience"),
      bio: form.get("bio"),
      skills: parseTags(form.get("skills")),
      interests: parseTags(form.get("interests")),
      discoverableOptIn: form.get("discoverableOptIn") === "on",
    });
    if (!parsed.success) {
      setFieldErrors(parsed.error.flatten().fieldErrors);
      setError("Check the highlighted fields and try again.");
      return;
    }

    const cvInput = event.currentTarget.elements.namedItem("cv");
    setSubmitting(true);
    try {
      const response = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      if (!response.ok) {
        const data = await response.json();
        setFieldErrors(data.fieldErrors ?? {});
        setError(data.message ?? "Could not save your profile. Try again.");
        return;
      }
      if (selectedCv) {
        try {
          await uploadCv(selectedCv);
          if (cvInput instanceof HTMLInputElement) cvInput.value = "";
        } catch {
          setCvError("Your profile was saved, but your CV was not uploaded. Check that it is a valid PDF no larger than 4 MB and try again.");
          return;
        }
      }
      if (onboarding) window.location.assign("/dashboard");
      else {
        setSaved(true);
        router.refresh();
      }
    } catch {
      setError("Could not save your profile. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  function fieldError(name: string) {
    return fieldErrors[name]?.length ? (
      <p id={`${name}-error`} className="mt-1 text-sm text-red-800">{fieldErrors[name]?.[0]}</p>
    ) : null;
  }

  function fieldFeedback(name: string) {
    return fieldErrors[name]?.length
      ? { "aria-invalid": true as const, "aria-describedby": `${name}-error` }
      : {};
  }

  return (
    <form method="post" onSubmit={saveProfile} className="max-w-3xl space-y-7 rounded-xl border border-surface-border bg-white p-5 shadow-card sm:p-7">
      <fieldset className="space-y-4" disabled={submitting}>
        <legend className="mb-1 text-lg font-bold text-ross-navy">Name and degree program</legend>
        <div>
          <label htmlFor="verified-email" className={labelClass}>Verified email</label>
          <input id="verified-email" className={`${fieldClass} bg-surface-muted`} value={profile.email}
            aria-describedby="email-note" readOnly />
          <p id="email-note" className="mt-1.5 text-xs leading-relaxed text-ink-muted">
            Verifying your @umich.edu email confirms address ownership, not Ross enrollment.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="fullName" className={labelClass}>Full name</label>
            <input id="fullName" name="fullName" autoComplete="name" required minLength={2} maxLength={120}
              defaultValue={blank ? "" : profile.fullName} className={fieldClass} {...fieldFeedback("fullName")} />
            {fieldError("fullName")}
          </div>
          <div>
            <label htmlFor="programCategory" className={labelClass}>Degree program</label>
            <select id="programCategory" name="programCategory" required={!canKeepLegacyProgram}
              value={degreeProgram} onChange={(event) => changeDegreeProgram(event.target.value)}
              className={fieldClass} {...fieldFeedback("programCategory")}>
              <option value="" disabled={!canKeepLegacyProgram}>
                {canKeepLegacyProgram ? "Keep current degree program" : "Select your degree program"}
              </option>
              {MBA_PROGRAM_CATEGORIES.map((category) => (
                <option key={category} value={category}>{PROGRAM_CATEGORY_LABELS[category]}</option>
              ))}
              <optgroup label="Ross one-year master's programs">
                {ROSS_MASTERS_PROGRAMS.map((name) => <option key={name} value={name}>{name}</option>)}
              </optgroup>
            </select>
            {fieldError("programCategory")}
          </div>
        </div>
        <div hidden={namedMasters || keepingLegacyProgram}>
          <label htmlFor="programDetail" className={labelClass}>Program detail <span className="font-normal">(optional)</span></label>
          <input id="programDetail" name="programDetail" maxLength={120} placeholder="e.g. Full-time MBA"
            value={programDetail} onChange={(event) => setProgramDetail(event.target.value)}
            className={fieldClass} {...fieldFeedback("programDetail")} />
          {fieldError("programDetail")}
        </div>
        <div>
          <label htmlFor="graduationYear" className={labelClass}>Graduation year <span className="font-normal">(optional)</span></label>
          <input id="graduationYear" name="graduationYear" type="number" min={2020} max={2040}
            defaultValue={blank ? "" : profile.graduationYear ?? ""} className={fieldClass} {...fieldFeedback("graduationYear")} />
          {fieldError("graduationYear")}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {(["priorIndustry", "targetIndustry"] as const).map((name) => (
            <div key={name}>
              <label htmlFor={name} className={labelClass}>
                {name === "priorIndustry" ? "Prior industry" : "Industry you want to go into"} <span className="font-normal">(optional)</span>
              </label>
              <input id={name} name={name} maxLength={120} defaultValue={blank ? "" : profile[name] ?? ""}
                className={fieldClass} {...fieldFeedback(name)} />
              {fieldError(name)}
            </div>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-3 border-t border-surface-border pt-4" disabled={submitting || cvBusy}>
        <legend className="pr-2 text-lg font-bold text-ross-navy">Private résumé</legend>
        <label htmlFor="cv" className={labelClass}>CV or résumé <span className="font-normal">(optional)</span></label>
        <input id="cv" name="cv" type="file" accept="application/pdf" className={fieldClass}
          aria-describedby={cvError ? "cv-note cv-error" : "cv-note"} />
        <p id="cv-note" className="text-sm text-ink-muted">
          PDF only, up to 4 MB. Save your profile to upload or replace it. Only you and authorized organizers can access it; it never appears in teammate discovery.
        </p>
        {cv.cvFilename && (
          <div className="space-y-2">
            <p className="break-all text-sm text-ink">{cv.cvFilename}
              {cv.cvUploadedAt && <> · Uploaded <time dateTime={cv.cvUploadedAt}>{cv.cvUploadedAt.slice(0, 10)}</time></>}
            </p>
            <div className="flex flex-wrap gap-4 text-sm font-semibold text-ross-navy">
              <button type="button" className="underline" onClick={() => void manageCv("GET")}>Download CV</button>
              <button type="button" className="underline" onClick={() => void manageCv("DELETE")}>Remove CV</button>
            </div>
          </div>
        )}
        {cvError && <p id="cv-error" role="alert" className="text-sm text-red-800">{cvError}</p>}
      </fieldset>

      <fieldset className="space-y-4 border-t border-surface-border pt-4" disabled={submitting}>
        <legend className="pr-2 text-lg font-bold text-ross-navy">Team-finding details</legend>
        <p className="text-sm text-ink-muted">These fields are optional. Don’t include sensitive information, student IDs or résumés.</p>
        {(["bio", "experience"] as const).map((name) => (
          <div key={name}>
            <label htmlFor={name} className={labelClass}>{name === "bio" ? "Short bio" : "Experience"}</label>
            <textarea id={name} name={name} rows={3} maxLength={500} defaultValue={blank ? "" : profile[name] ?? ""}
              className={fieldClass} {...fieldFeedback(name)} />
            {fieldError(name)}
          </div>
        ))}
        <div className="grid gap-4 sm:grid-cols-2">
          {(["skills", "interests"] as const).map((name) => (
            <div key={name}>
              <label htmlFor={name} className={`${labelClass} capitalize`}>{name}</label>
              <input id={name} name={name} defaultValue={blank ? "" : profile[name].join(", ")} className={fieldClass}
                aria-describedby="tags-note" {...fieldFeedback(name)} />
              {fieldError(name)}
            </div>
          ))}
        </div>
        <p id="tags-note" className="text-xs text-ink-muted">Separate items with commas (up to 15 per field, 50 characters each).</p>
        <label className="flex items-start gap-3 rounded-lg bg-surface-muted p-4 text-sm">
          <input className="mt-1 size-4 shrink-0 accent-ross-navy" type="checkbox" name="discoverableOptIn"
            defaultChecked={!blank && profile.discoverableOptIn} />
          <span><strong className="block text-ross-navy">Show my profile in teammate discovery</strong>
            <span className="text-ink-muted">Opt in to let verified participants see your name, program, bio and skills. Your email is not listed.</span>
          </span>
        </label>
      </fieldset>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={submitting || cvBusy}
          className="rounded-md bg-ross-navy px-5 py-2.5 text-sm font-bold text-white hover:bg-ross-navy-soft disabled:opacity-60">
          {submitting ? "Saving…" : onboarding ? "Save and continue" : "Save profile"}
        </button>
        {error && <p role="alert" className="text-sm font-medium text-red-800">{error}</p>}
        {saved && <p role="status" className="text-sm font-medium text-emerald-900">Profile saved.</p>}
      </div>
    </form>
  );
}
