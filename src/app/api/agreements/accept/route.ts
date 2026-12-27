import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const acceptanceSchema = z.object({ agreementId: z.string().uuid() }).strict();

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  if (!ctx.roles.includes("participant")) {
    return NextResponse.json({ error: "forbidden", message: "Acceptance is available to participants only." }, { status: 403 });
  }

  const parsed = acceptanceSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_agreement" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: "agreements_unavailable" }, { status: 503 });

  const { agreementId } = parsed.data;
  const { data: agreement, error } = await supabase.from("agreements")
    .select("id, version, is_binding").eq("event_id", DEFAULT_EVENT_ID)
    .eq("id", agreementId).eq("publication_status", "approved").maybeSingle();

  if (error) return NextResponse.json({ error: "agreements_unavailable" }, { status: 503 });
  if (!agreement) {
    return NextResponse.json({
      error: "agreement_not_approved",
      message: "Only approved competition agreements can be accepted.",
    }, { status: 400 });
  }

  const { error: insertError } = await supabase.from("agreement_acceptances").upsert({
    event_id: DEFAULT_EVENT_ID,
    agreement_id: agreement.id,
    user_id: ctx.userId,
  }, { onConflict: "agreement_id,user_id", ignoreDuplicates: true });

  if (insertError) return NextResponse.json({ error: "acceptance_failed" }, { status: 503 });

  const { data: receipt, error: receiptError } = await supabase.from("agreement_acceptances")
    .select("accepted_at").eq("event_id", DEFAULT_EVENT_ID)
    .eq("agreement_id", agreement.id).eq("user_id", ctx.userId).single();

  if (receiptError || !receipt) return NextResponse.json({ error: "acceptance_failed" }, { status: 503 });

  return NextResponse.json({
    accepted: true,
    agreementId: agreement.id,
    version: agreement.version,
    acceptedAt: receipt.accepted_at,
    isBinding: agreement.is_binding,
  });
}
