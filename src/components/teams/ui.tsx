import Link from "next/link";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import { getParticipantStatus } from "@/lib/teams/status";
import type { TeamWorkspace } from "@/lib/teams/types";

export const buttonClass =
  "rounded-md bg-ross-navy px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-ross-navy-soft disabled:cursor-not-allowed disabled:opacity-50";
export const secondaryButtonClass =
  "rounded-md border border-ross-navy px-3 py-1.5 text-xs font-semibold text-ross-navy transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50";
export const inputClass =
  "mt-1 w-full rounded-md border border-surface-border bg-white px-3 py-2 text-sm text-ink";
export const labelClass = "block text-sm font-semibold text-ross-navy";

export function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-surface-border bg-white p-5 shadow-card sm:p-6">
      <h2 className="text-lg font-bold text-ross-navy">{title}</h2>
      <div className="mt-3 space-y-4">{children}</div>
    </section>
  );
}

export function ParticipantNav({ myTeam, directory }: { myTeam: boolean; directory: boolean }) {
  return (
    <nav aria-label="Participant" className="flex gap-4 text-sm font-semibold text-ross-navy">
      <Link href="/dashboard" className="underline-offset-4 hover:underline">
        Dashboard
      </Link>
      {myTeam && (
        <Link href="/team" className="underline-offset-4 hover:underline">
          My team
        </Link>
      )}
      {directory && (
        <Link href="/find-teammates" className="underline-offset-4 hover:underline">
          Find teammates
        </Link>
      )}
    </nav>
  );
}

export function StatusCard({ workspace }: { workspace: TeamWorkspace }) {
  const { team, registration } = workspace;
  const status = getParticipantStatus(workspace);

  return (
    <section
      aria-label="Registration status"
      className="rounded-xl border-l-4 border-ross-maize bg-ross-maize-tint p-5"
    >
      <p className="text-xl font-bold text-ross-navy">{status.label}</p>
      <p className="mt-1 text-sm text-ink">{status.nextAction}</p>
      {team?.teamNumber != null && (
        <p className="mt-1 text-sm font-semibold text-ross-navy">
          {formatTeamNumber(team.teamNumber)}
        </p>
      )}
      {registration.full && team?.status !== "registered" && team?.status !== "locked" && (
        <p className="mt-2 text-sm font-semibold text-ross-navy">
          {registration.waitlist
            ? "Registration is full — new requests join the waitlist."
            : "Registration is full."}
        </p>
      )}
      <p className="mt-2 text-xs text-ink-muted">
        Competition registration is separate from RSVPing to events on MaizePages.
      </p>
    </section>
  );
}
