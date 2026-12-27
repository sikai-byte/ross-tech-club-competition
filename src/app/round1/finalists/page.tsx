import { notFound } from "next/navigation";
import { ParticipantPage } from "@/components/participant-page";
import { roundCard } from "@/components/round1/ui";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { formatTeamNumber } from "@/lib/domain/eligibility";
import { round1Enabled } from "@/lib/round1/server";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function Round1Finalists() {
  if (!round1Enabled()) notFound();
  const db = createServiceRoleSupabaseClient();
  if (!db) notFound();
  const { data, error } = await db.rpc("round1_read", {
    p_event: DEFAULT_EVENT_ID, p_user: null, p_aal: "aal1", p_view: "finalists",
  });
  if (error || !Array.isArray(data)) notFound();
  const numbers = data as number[];
  return <ParticipantPage user={null} eyebrow="Competition results · Round 1" title="Finalist teams"
    description="The organizing committee approved the following teams to advance to the finals. Only team numbers are published.">
    <section className={roundCard}>{numbers.length
      ? <ul className="grid gap-3 sm:grid-cols-3">{numbers.map((number) =>
        <li key={number} className="rounded-lg bg-surface-muted p-4 font-semibold text-ross-navy">{formatTeamNumber(number)}</li>)}</ul>
      : <p>No teams advanced to the finals.</p>}</section>
  </ParticipantPage>;
}
