import { notFound, redirect } from "next/navigation";
import { requireEventRole } from "@/lib/auth/session";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/admin";
import type { PublicCloseout } from "./model";

export const closeoutEnabled = () => getFeatureFlags().closeoutWorkflowEnabled;

export async function closeoutAccess() {
  if (!closeoutEnabled()) return { ok: false as const, status: 404 };
  const { ctx, decision } = await requireEventRole("organizer");
  if (!ctx || ctx.synthetic) return { ok: false as const, status: 401 };
  if (!decision.allowed) {
    return { ok: false as const, status: 403, mfa: decision.code === "mfa_required" };
  }
  const db = createServiceRoleSupabaseClient();
  if (!db) return { ok: false as const, status: 503 };
  return {
    ok: true as const,
    db,
    scope: { p_event: DEFAULT_EVENT_ID, p_user: ctx.userId, p_aal: ctx.mfaLevel },
  };
}

export async function closeoutPage() {
  const access = await closeoutAccess();
  if (access.ok) return access;
  if (access.status === 401) redirect("/auth/sign-in");
  if (access.status === 403) redirect(access.mfa ? "/organizer/mfa" : "/dashboard");
  notFound();
}

export async function loadPublicCloseout(): Promise<PublicCloseout | null> {
  if (!closeoutEnabled()) return null;
  const db = createServiceRoleSupabaseClient();
  if (!db) return null;
  const { data, error } = await db.rpc("closeout_public_showcase", { p_event: DEFAULT_EVENT_ID });
  return error ? null : data as PublicCloseout | null;
}
