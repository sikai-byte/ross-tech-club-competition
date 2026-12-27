import { describeError, NOTICE_MESSAGES } from "@/lib/organizer/messages";

export const inputClass =
  "w-full rounded-md border border-surface-border bg-white px-3 py-2 text-sm text-ink";
export const buttonClass =
  "rounded-md bg-ross-navy px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-ross-navy-soft";
export const secondaryButtonClass =
  "rounded-md border border-ross-navy bg-white px-4 py-2 text-sm font-semibold text-ross-navy transition-colors hover:bg-surface-muted";
export const cardClass = "rounded-xl border border-surface-border bg-white p-4 shadow-card sm:p-5";
export const linkClass = "font-semibold text-ross-navy underline underline-offset-4";

export function formatEastern(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Detroit",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function PageTitle({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-5">
      <h1 className="text-2xl font-bold tracking-tight text-ross-navy">{title}</h1>
      {children && <p className="mt-1 text-sm text-ink-muted">{children}</p>}
    </div>
  );
}

export function Flash({ error, notice }: { error?: string; notice?: string }) {
  if (error) {
    return (
      <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
        {describeError(error)}
      </p>
    );
  }
  const message = notice ? NOTICE_MESSAGES[notice] : undefined;
  return message ? (
    <p role="status" className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
      {message}
    </p>
  ) : null;
}

export function Select({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value?: string;
  options: [string, string][];
}) {
  return (
    <label className="text-xs font-semibold text-ross-navy">
      {label}
      <select name={name} defaultValue={value ?? ""} className={`mt-1 ${inputClass}`}>
        <option value="">All</option>
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-block rounded-full bg-ross-maize-tint px-2 py-0.5 text-xs font-medium text-ross-navy">
      {children}
    </span>
  );
}
