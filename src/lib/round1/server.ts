import { notFound, redirect } from "next/navigation";
import { requireEventRole } from "@/lib/auth/session";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/admin";

export const round1Enabled = () => getFeatureFlags().round1SubmissionsEnabled;
export type Round1Role = "participant" | "judge" | "organizer";

export async function round1Access(role: Round1Role) {
  if (!round1Enabled()) return { ok: false as const, status: 404 };
  const { ctx, decision } = await requireEventRole(role);
  if (!ctx || ctx.synthetic) return { ok: false as const, status: 401 };
  if (!decision.allowed) {
    return { ok: false as const, status: 403, mfa: decision.code === "mfa_required" };
  }
  const db = createServiceRoleSupabaseClient();
  if (!db) return { ok: false as const, status: 503 };
  return { ok: true as const, ctx, db, scope: { p_event: DEFAULT_EVENT_ID, p_user: ctx.userId, p_aal: ctx.mfaLevel } };
}

export async function round1Page(role: Round1Role) {
  const access = await round1Access(role);
  if (access.ok) return access;
  if (access.status === 401) redirect("/auth/sign-in");
  if (access.status === 403) redirect(access.mfa ? "/organizer/mfa" : "/dashboard");
  notFound();
}
