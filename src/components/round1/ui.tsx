import type { ReactNode } from "react";

export const roundCard = "rounded-xl border border-surface-border bg-white p-5 shadow-card sm:p-6";
export const roundLink = "font-semibold text-ross-navy underline underline-offset-4";
export const roundField = "mt-1 block w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-sm";
export const roundButton = "rounded-md bg-ross-navy px-4 py-2 text-sm font-semibold text-white hover:bg-ross-navy/85 disabled:opacity-50";

export function RoundHeading({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return <header className="mb-6 rounded-xl border-l-4 border-ross-maize bg-ross-navy p-5 text-white sm:p-7">
    <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-ross-maize">{eyebrow}</p>
    <h1 className="text-3xl font-bold">{title}</h1>
    <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/90">{children}</p>
  </header>;
}

export function DueInput({ label = "Due date" }: { label?: string }) {
  return <label className="block text-sm font-semibold text-ross-navy">{label} (with time zone)
    <input className={roundField} name="due" required placeholder="2027-02-05T15:00:00-05:00" />
    <span className="mt-1 block text-xs font-normal text-ink-muted">Example: 2027-02-05T15:00:00-05:00 for 3:00 PM Eastern Standard Time.</span>
  </label>;
}

export function ReasonInput() {
  return <label className="block text-sm font-semibold text-ross-navy">Reason
    <input className={roundField} name="reason" required maxLength={2000} />
  </label>;
}

export function PaperInput() {
  return <label className="block text-sm font-semibold text-ross-navy">White paper PDF
    <input className={roundField} name="file" type="file" accept="application/pdf,.pdf" required />
  </label>;
}
