import Link from "next/link";
import { cardClass, formatEastern, linkClass, PageTitle } from "@/components/organizer/ui";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { requireOrganizer } from "@/lib/organizer/guard";

const PAGE_SIZE = 50;

interface AuditRow {
  id: string;
  actor_user_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  reason: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { supabase } = await requireOrganizer();
  const page = Math.max(1, Math.floor(Number((await searchParams).page)) || 1);

  // One extra row tells whether an older page exists.
  const { data, error } = await supabase
    .from("audit_events")
    .select("id, actor_user_id, action, target_type, target_id, reason, metadata, created_at")
    .eq("event_id", DEFAULT_EVENT_ID)
    .order("created_at", { ascending: false })
    .order("id")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  if (error) throw new Error(`Audit query failed: ${error.message}`);
  const rows = (data ?? []) as AuditRow[];

  const ids = [...new Set(rows.flatMap((r) => [r.actor_user_id, r.target_type === "user" ? r.target_id : null]))].filter(
    (id): id is string => id !== null
  );
  const { data: profiles } = await supabase.from("profiles").select("id, email").in("id", ids);
  const emails = new Map((profiles ?? []).map((p) => [p.id as string, p.email as string]));
  const who = (id: string | null) => (id ? (emails.get(id) ?? id) : "system");

  return (
    <>
      <PageTitle title="Audit log">Append-only. Newest first, times in ET.</PageTitle>
      {rows.length === 0 ? (
        <p className={`${cardClass} text-sm text-ink-muted`}>No audit entries on this page.</p>
      ) : (
        <ol className="divide-y divide-surface-border rounded-xl border border-surface-border bg-white">
          {rows.slice(0, PAGE_SIZE).map((row) => (
            <li key={row.id} className="p-4 text-sm">
              <p className="flex flex-wrap justify-between gap-2">
                <code className="font-mono text-xs font-semibold text-ross-navy">{row.action}</code>
                <span className="text-xs text-ink-muted">{formatEastern(row.created_at)}</span>
              </p>
              <p className="mt-1 break-all text-xs">
                By {who(row.actor_user_id)}
                {row.target_type === "user" && ` · for ${who(row.target_id)}`}
                {typeof row.metadata.team_name === "string" && ` · ${row.metadata.team_name}`}
              </p>
              {row.reason && <p className="mt-1">Reason: {row.reason}</p>}
              {Object.keys(row.metadata).length > 0 && (
                <details className="mt-1 text-xs text-ink-muted">
                  <summary className="cursor-pointer">Details</summary>
                  <pre className="mt-1 whitespace-pre-wrap break-all font-mono">
                    {JSON.stringify(row.metadata, null, 2)}
                  </pre>
                </details>
              )}
            </li>
          ))}
        </ol>
      )}
      <nav aria-label="Audit log pages" className="mt-4 flex gap-4 text-sm">
        {page > 1 && (
          <Link href={`/organizer/audit?page=${page - 1}`} className={linkClass}>
            Newer
          </Link>
        )}
        {rows.length > PAGE_SIZE && (
          <Link href={`/organizer/audit?page=${page + 1}`} className={linkClass}>
            Older
          </Link>
        )}
      </nav>
    </>
  );
}
