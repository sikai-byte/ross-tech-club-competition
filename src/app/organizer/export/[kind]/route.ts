import { NextResponse } from "next/server";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { loadOrganizerSnapshot } from "@/lib/organizer/data";
import { buildExportRows, EXPORT_KINDS, toCsv, type ExportKind } from "@/lib/organizer/export";
import { checkOrganizer } from "@/lib/organizer/guard";

export async function GET(_request: Request, { params }: { params: Promise<{ kind: string }> }) {
  const access = await checkOrganizer();
  if (!access.ok) {
    return NextResponse.json(
      { error: access.code },
      { status: access.code === "unauthenticated" ? 401 : 403 }
    );
  }

  const { kind } = await params;
  if (!EXPORT_KINDS.includes(kind as ExportKind)) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const snapshot = await loadOrganizerSnapshot(access.supabase, DEFAULT_EVENT_ID);
  const rows = buildExportRows(kind as ExportKind, snapshot);

  // No file leaves unless the export is on the audit log.
  const { error } = await access.supabase.rpc("organizer_record_export", {
    p_event_id: DEFAULT_EVENT_ID,
    p_kind: kind,
    p_row_count: rows.length - 1,
  });
  if (error) {
    return NextResponse.json({ error: "audit_failed" }, { status: 500 });
  }

  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${kind}-${date}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
