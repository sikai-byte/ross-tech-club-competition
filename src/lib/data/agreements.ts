import type { AuthenticatedContext } from "@/lib/auth/session";
import {
  PROVISIONAL_AGREEMENT_DEFAULT,
  type AgreementAcceptance,
  type AgreementDocument,
} from "@/lib/config/agreements";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export function getBindingAgreementStatus({
  agreements,
  acceptances,
}: {
  agreements: AgreementDocument[];
  acceptances: AgreementAcceptance[];
}) {
  const current = agreements.find((item) => item.isBinding && item.publicationStatus === "approved");
  const bindingAgreementAccepted = Boolean(current && acceptances.some((item) => item.agreementId === current.id));
  return {
    hasBindingAgreement: Boolean(current),
    bindingAgreementAccepted,
    label: !current ? "Binding terms not yet approved"
      : bindingAgreementAccepted ? `Accepted · v${current.version}`
      : `Acceptance needed · v${current.version}`,
  };
}

export async function loadAgreements(ctx: AuthenticatedContext | null): Promise<{
  agreements: AgreementDocument[];
  acceptances: AgreementAcceptance[];
}> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return { agreements: [PROVISIONAL_AGREEMENT_DEFAULT], acceptances: [] };

  const [documents, receipts] = await Promise.all([
    supabase.from("agreements").select("id, version, title, body_markdown, is_binding")
      .eq("event_id", DEFAULT_EVENT_ID).eq("publication_status", "approved")
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
    ctx ? supabase.from("agreement_acceptances").select("agreement_id, accepted_at")
      .eq("event_id", DEFAULT_EVENT_ID).eq("user_id", ctx.userId)
      : { data: [], error: null },
  ]);

  if (documents.error || receipts.error) throw new Error("Unable to load rules and privacy.");
  const agreements: AgreementDocument[] = (documents.data ?? []).map((row) => ({
    id: row.id,
    version: row.version,
    title: row.title,
    body: row.body_markdown,
    isBinding: row.is_binding,
    publicationStatus: "approved",
  }));

  return {
    agreements: agreements.length ? agreements : [PROVISIONAL_AGREEMENT_DEFAULT],
    acceptances: (receipts.data ?? []).map((row) => ({
      agreementId: row.agreement_id,
      acceptedAt: row.accepted_at,
    })),
  };
}
