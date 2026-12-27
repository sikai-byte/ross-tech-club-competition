"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Eye,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import { DemoJudgingTab } from "@/components/demo-judging-tab";
import { DemoPromptsTab } from "@/components/demo-prompts-tab";

type DemoTab = "student" | "teams" | "prompts" | "judging" | "organizer";
type CompositionScenario = "four_mba" | "two_mba_two_masters" | "one_mba_three_masters";

interface DemoMember {
  name: string;
  degree: string;
  role: string;
  agreementAccepted: boolean;
}

const TEAM_SCENARIOS: Record<
  CompositionScenario,
  {
    label: string;
    teamName: string;
    eligible: boolean;
    summary: string;
    members: DemoMember[];
  }
> = {
  four_mba: {
    label: "4 MBAs (Valid)",
    teamName: "Maize Builders",
    eligible: true,
    summary: "Eligible for registration — 4 members, all declared MBA, all agreements signed.",
    members: [
      { name: "Alex Rivera", degree: "MBA", role: "Team lead · Product", agreementAccepted: true },
      { name: "Jordan Chen", degree: "MBA", role: "Strategy & GTM", agreementAccepted: true },
      { name: "Priya Patel", degree: "MBA", role: "UX & Prototyping", agreementAccepted: true },
      { name: "Samir Haddad", degree: "MBA", role: "Data & Architecture", agreementAccepted: true },
    ],
  },
  two_mba_two_masters: {
    label: "2 MBA + 2 Master's (Valid)",
    teamName: "Wolverine Product Lab",
    eligible: true,
    summary:
      "Eligible for registration — 4 members with 2 MBAs and 2 Ross one-year master's students (MM + MBAn).",
    members: [
      { name: "Alex Rivera", degree: "MBA", role: "Product Lead", agreementAccepted: true },
      { name: "Taylor Brooks", degree: "MBA", role: "Customer Discovery", agreementAccepted: true },
      { name: "Maya Lin", degree: "Master of Business Analytics (MBAn)", role: "Data & AI", agreementAccepted: true },
      { name: "Devon Park", degree: "Master of Management (MM)", role: "UX & Demo", agreementAccepted: true },
    ],
  },
  one_mba_three_masters: {
    label: "1 MBA + 3 Master's (Blocked)",
    teamName: "Ann Arbor Ventures",
    eligible: false,
    summary:
      "Ineligible composition — teams with one-year master's students must include at least two MBAs (currently 1 MBA, 3 Master's).",
    members: [
      { name: "Alex Rivera", degree: "MBA", role: "Product Lead", agreementAccepted: true },
      { name: "Maya Lin", degree: "Master of Business Analytics (MBAn)", role: "Analytics", agreementAccepted: true },
      { name: "Devon Park", degree: "Master of Management (MM)", role: "Operations", agreementAccepted: true },
      { name: "Hannah Kim", degree: "Master of Supply Chain Management (MSCM)", role: "Systems", agreementAccepted: true },
    ],
  },
};

const SYNTHETIC_DIRECTORY = [
  {
    id: "dir-1",
    name: "Maya Lin",
    degree: "Master of Business Analytics (MBAn)",
    skills: ["Analytics", "AI Prototyping", "SQL"],
    seeking: "Looking for a 4-person team focused on B2B SaaS or fintech.",
  },
  {
    id: "dir-2",
    name: "Jordan Chen",
    degree: "MBA",
    skills: ["Product Strategy", "Customer Discovery", "Pitching"],
    seeking: "Former PM; excited to pair with analytics and design teammates.",
  },
  {
    id: "dir-3",
    name: "Priya Patel",
    degree: "MBA",
    skills: ["UX Design", "AI Prototyping", "Figma"],
    seeking: "Focused on rapid prototyping with Devin and live demo polish.",
  },
  {
    id: "dir-4",
    name: "Devon Park",
    degree: "Master of Management (MM)",
    skills: ["Product Strategy", "UX Design", "Operations"],
    seeking: "Available evenings & weekends for kickoff through finals.",
  },
];

const SYNTHETIC_ORGANIZER_TEAMS = [
  {
    teamNumber: "Team 01",
    name: "Maize Builders",
    composition: "4 MBA",
    status: "Registered",
    agreements: "4/4 signed",
  },
  {
    teamNumber: "Team 02",
    name: "Wolverine Product Lab",
    composition: "2 MBA · 1 MBAn · 1 MM",
    status: "Registered",
    agreements: "4/4 signed",
  },
  {
    teamNumber: "—",
    name: "Ann Arbor Ventures",
    composition: "1 MBA · 1 MBAn · 1 MM · 1 MSCM",
    status: "Needs Review",
    agreements: "4/4 signed",
  },
  {
    teamNumber: "—",
    name: "Ross AI Studio",
    composition: "3 MBA (forming)",
    status: "Forming",
    agreements: "2/3 signed",
  },
];

export function DemoPreview() {
  const [activeTab, setActiveTab] = useState<DemoTab>("student");
  const [scenario, setScenario] = useState<CompositionScenario>("two_mba_two_masters");
  const [skillFilter, setSkillFilter] = useState<string>("All");

  const currentScenario = TEAM_SCENARIOS[scenario];
  const skills = ["All", "Product Strategy", "AI Prototyping", "UX Design", "Analytics"];
  const filteredDirectory =
    skillFilter === "All"
      ? SYNTHETIC_DIRECTORY
      : SYNTHETIC_DIRECTORY.filter((p) => p.skills.includes(skillFilter));

  return (
    <main id="main-content" className="bg-surface-muted">
      {/* Unmistakable synthetic preview banner */}
      <div className="border-b border-amber-300 bg-ross-maize-tint">
        <div className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs text-ross-navy sm:px-6 lg:px-10 xl:px-12">
          <div className="flex items-center gap-2 font-medium">
            <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>Interactive Review Demo (Synthetic Data Only):</strong> Explore the student,
              teams, prompts, judging, and organizer workflows before Supabase and live registration
              are connected. No data is saved.
            </span>
          </div>
          <span className="rounded-full bg-ross-navy px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ross-maize">
            READ-ONLY PREVIEW
          </span>
        </div>
      </div>

      <div className="w-full px-4 py-8 sm:px-6 lg:px-10 xl:px-12">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-ross-maize-dark">
              Platform Walkthrough
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ross-navy sm:text-3xl">
              Ross Tech Club Competition Portal Demo
            </h1>
          </div>

          {/* Role & workflow switcher — Fitts's Law (>=44px) */}
          <div
            role="tablist"
            aria-label="Demo role views"
            className="flex flex-wrap rounded-lg border border-surface-border bg-white p-1 shadow-card"
          >
            {(
              [
                { id: "student", label: "Student" },
                { id: "teams", label: "Teams & Finder" },
                { id: "prompts", label: "Prompts" },
                { id: "judging", label: "Judge Scoring" },
                { id: "organizer", label: "Organizer" },
              ] as const
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex min-h-[44px] items-center rounded-md px-4 text-sm font-semibold transition-colors ${
                    selected
                      ? "bg-ross-navy text-white"
                      : "text-ink-muted hover:bg-surface-muted hover:text-ross-navy"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* TAB 1: STUDENT VIEW */}
        {activeTab === "student" && (
          <section aria-label="Student view preview" className="mt-8 grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <div className="rounded-xl border border-surface-border bg-white p-6 shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      Signed-in Participant (Synthetic)
                    </p>
                    <h2 className="mt-1 font-display text-xl font-bold text-ross-navy">
                      Alex Rivera · Ross MBA 2027
                    </h2>
                    <p className="mt-0.5 font-mono text-xs text-ink-muted">
                      alex.demo@umich.edu · Verified via 6-digit OTP
                    </p>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                    Onboarding complete
                  </span>
                </div>

                {/* Goal-Gradient 3-step onboarding checklist */}
                <ol className="mt-6 grid gap-3 sm:grid-cols-3">
                  {[
                    { step: "1. Email verified", detail: "@umich.edu OTP confirmed" },
                    { step: "2. Degree declared", detail: "MBA · Discoverable opt-in" },
                    { step: "3. Rules accepted", detail: "v1.0 Rules & Privacy" },
                  ].map((item) => (
                    <li
                      key={item.step}
                      className="rounded-lg border border-surface-border bg-surface-muted p-3.5"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-bold text-ross-navy">
                        <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                        <span>{item.step}</span>
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">{item.detail}</p>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="rounded-xl border border-surface-border bg-white p-6 shadow-card">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2 text-ross-navy">
                    <Users className="h-5 w-5" aria-hidden="true" />
                    <h3 className="font-display text-base font-bold">
                      Team Status: Wolverine Product Lab
                    </h3>
                  </div>
                  <span className="rounded-md bg-ross-maize-tint px-2.5 py-1 font-mono text-xs font-bold text-ross-navy">
                    Team 02 · Registered
                  </span>
                </div>
                <p className="mt-2 text-sm text-ink-muted">
                  4 of 4 members confirmed (2 MBA, 1 MBAn, 1 MM). Competition registration is
                  complete and separate from MaizePages event RSVPs.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("teams")}
                  className="mt-4 inline-flex min-h-[44px] items-center rounded-md bg-ross-navy px-4 text-sm font-semibold text-white transition-colors hover:bg-ross-navy-soft"
                >
                  Open Teams &amp; Teammate Finder preview
                </button>
              </div>
            </div>

            <aside className="rounded-xl border border-surface-border bg-white p-6 shadow-card">
              <div className="flex items-center gap-2 text-ross-navy">
                <Calendar className="h-5 w-5" aria-hidden="true" />
                <h3 className="font-display text-base font-bold">Confirmed Milestones (ET)</h3>
              </div>
              <ul className="mt-4 space-y-3 text-sm">
                <li className="rounded-lg bg-surface-muted p-3">
                  <p className="font-semibold text-ross-navy">Virtual Info Session</p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-muted">
                    Fri Jan 15, 2027 · 1:00–2:00 PM ET
                  </p>
                </li>
                <li className="rounded-lg bg-surface-muted p-3">
                  <p className="font-semibold text-ross-navy">Registration Closes</p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-muted">
                    Thu Jan 21, 2027 · 11:59 PM ET
                  </p>
                </li>
                <li className="rounded-lg bg-surface-muted p-3">
                  <p className="font-semibold text-ross-navy">
                    In-Person Kickoff &amp; Round 1 Prompt Release
                  </p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-muted">
                    Fri Jan 22, 2027 · 3:00–4:00 PM ET
                  </p>
                </li>
                <li className="rounded-lg bg-surface-muted p-3">
                  <p className="font-semibold text-ross-navy">Round 1 Submission Due</p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-muted">
                    Fri Feb 5, 2027 · 3:00 PM ET
                  </p>
                </li>
                <li className="rounded-lg bg-surface-muted p-3">
                  <p className="font-semibold text-ross-navy">Finalists Announced</p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-muted">
                    Mon Feb 8, 2027 · by 11:59 PM ET
                  </p>
                </li>
                <li className="rounded-lg bg-surface-muted p-3">
                  <p className="font-semibold text-ross-navy">Round 2 Prompt Releases</p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-muted">
                    Tue Feb 9, 2027 · 12:00 AM ET
                  </p>
                </li>
                <li className="rounded-lg bg-surface-muted p-3">
                  <p className="font-semibold text-ross-navy">
                    Walkthrough Video &amp; Repo Due (Part 1)
                  </p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-muted">
                    Wed Feb 17, 2027 · 11:59 PM ET
                  </p>
                </li>
                <li className="rounded-lg bg-surface-muted p-3">
                  <p className="font-semibold text-ross-navy">
                    Live Finals Walkthrough at Ross (Part 2)
                  </p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-muted">
                    Fri Feb 19, 2027 · 8:30–11:30 AM ET
                  </p>
                </li>
              </ul>
            </aside>
          </section>
        )}

        {/* TAB 2: TEAMS & TEAMMATE FINDER */}
        {activeTab === "teams" && (
          <section aria-label="Teams and teammate finder preview" className="mt-8 space-y-6">
            <div className="rounded-xl border border-surface-border bg-white p-6 shadow-card">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-display text-lg font-bold text-ross-navy">
                    4-Person Team Eligibility &amp; Roster Checker
                  </h2>
                  <p className="mt-1 text-xs text-ink-muted">
                    Toggle a scenario below to preview how server-side MBA/master&apos;s composition
                    rules evaluate a team before registration.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(Object.keys(TEAM_SCENARIOS) as CompositionScenario[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setScenario(key)}
                      className={`inline-flex min-h-[44px] items-center rounded-md border px-3.5 text-xs font-semibold transition-colors ${
                        scenario === key
                          ? "border-ross-navy bg-ross-navy text-white"
                          : "border-surface-border bg-white text-ross-navy hover:bg-surface-muted"
                      }`}
                    >
                      {TEAM_SCENARIOS[key].label}
                    </button>
                  ))}
                </div>
              </div>

              <div
                role="status"
                className={`mt-5 flex items-start gap-2.5 rounded-lg border p-3.5 text-xs font-medium ${
                  currentScenario.eligible
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-red-200 bg-red-50 text-red-900"
                }`}
              >
                {currentScenario.eligible ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{currentScenario.summary}</span>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {currentScenario.members.map((member) => (
                  <div
                    key={member.name}
                    className="rounded-lg border border-surface-border bg-surface-muted p-4"
                  >
                    <p className="font-display text-sm font-bold text-ross-navy">{member.name}</p>
                    <p className="mt-1 text-xs font-medium text-ink">{member.degree}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">{member.role}</p>
                    <p className="mt-2.5 text-[11px] font-semibold text-emerald-800">
                      ✓ Rules &amp; Privacy signed
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-surface-border bg-white p-6 shadow-card">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-display text-lg font-bold text-ross-navy">
                    Opt-In Teammate Directory (Privacy-Scoped)
                  </h2>
                  <p className="mt-1 text-xs text-ink-muted">
                    Only opted-in students appear here. Personal email addresses stay private;
                    invites are sent server-side.
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {skills.map((skill) => (
                    <button
                      key={skill}
                      type="button"
                      onClick={() => setSkillFilter(skill)}
                      className={`inline-flex min-h-[38px] items-center rounded-full px-3 text-xs font-semibold transition-colors ${
                        skillFilter === skill
                          ? "bg-ross-maize text-ross-navy"
                          : "bg-surface-muted text-ink-muted hover:text-ross-navy"
                      }`}
                    >
                      {skill}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-5 grid gap-4 md:grid-cols-2">
                {filteredDirectory.map((person) => (
                  <div
                    key={person.id}
                    className="flex flex-col justify-between rounded-lg border border-surface-border p-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-display text-sm font-bold text-ross-navy">
                          {person.name}
                        </p>
                        <span className="rounded bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-ross-navy">
                          {person.degree}
                        </span>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                        {person.seeking}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {person.skills.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full bg-ross-maize-tint px-2.5 py-0.5 text-[11px] font-medium text-ross-navy"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* TAB 3: SCHEDULED PROMPTS */}
        <div hidden={activeTab !== "prompts"}>
          <DemoPromptsTab />
        </div>

        {/* TAB 4: JUDGE SCORING & COLLABORATION */}
        <div hidden={activeTab !== "judging"}>
          <DemoJudgingTab />
        </div>

        {/* TAB 5: ORGANIZER VIEW */}
        {activeTab === "organizer" && (
          <section aria-label="Organizer view preview" className="mt-8 space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-surface-border bg-white p-5 shadow-card">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Registered Teams
                </p>
                <p className="mt-1 font-display text-2xl font-bold tabular-nums text-ross-navy">
                  2 / 40
                </p>
                <p className="mt-1 text-xs text-ink-muted">Permanent non-identifying team numbers</p>
              </div>
              <div className="rounded-xl border border-surface-border bg-white p-5 shadow-card">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Pending Review
                </p>
                <p className="mt-1 font-display text-2xl font-bold tabular-nums text-ross-navy">
                  1
                </p>
                <p className="mt-1 text-xs text-ink-muted">Requires organizer eligibility decision</p>
              </div>
              <div className="rounded-xl border border-surface-border bg-white p-5 shadow-card">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Admin Access Policy
                </p>
                <p className="mt-1 flex items-center gap-1.5 font-display text-base font-bold text-ross-navy">
                  <ShieldCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                  <span>TOTP MFA (aal2) Required</span>
                </p>
                <p className="mt-1 text-xs text-ink-muted">All overrides recorded in audit log</p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-surface-border bg-white shadow-card">
              <div className="flex items-center justify-between border-b border-surface-border px-6 py-4">
                <div className="flex items-center gap-2 text-ross-navy">
                  <UserCheck className="h-5 w-5" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold">
                    Organizer Team Roster (Synthetic)
                  </h2>
                </div>
                <span className="text-xs text-ink-muted">CSV export available when live</span>
              </div>

              <table className="w-full text-left text-sm">
                <thead className="bg-surface-muted text-xs uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="px-6 py-3 font-semibold">Team #</th>
                    <th className="px-6 py-3 font-semibold">Team Name</th>
                    <th className="px-6 py-3 font-semibold">Degree Breakdown</th>
                    <th className="px-6 py-3 font-semibold">Agreements</th>
                    <th className="px-6 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {SYNTHETIC_ORGANIZER_TEAMS.map((row) => (
                    <tr key={row.name}>
                      <td className="px-6 py-3.5 font-mono text-xs font-semibold text-ross-navy">
                        {row.teamNumber}
                      </td>
                      <td className="px-6 py-3.5 font-semibold text-ross-navy">{row.name}</td>
                      <td className="px-6 py-3.5 text-xs text-ink-muted">{row.composition}</td>
                      <td className="px-6 py-3.5 font-mono text-xs text-ink-muted">
                        {row.agreements}
                      </td>
                      <td className="px-6 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            row.status === "Registered"
                              ? "bg-emerald-50 text-emerald-800"
                              : row.status === "Needs Review"
                                ? "bg-amber-100 text-amber-900"
                                : "bg-surface-muted text-ink-muted"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
