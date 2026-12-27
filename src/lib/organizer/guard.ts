import { redirect } from "next/navigation";
import { requireEventRole } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * Must be called by every organizer page, server action and route handler;
 * a layout check alone does not protect any of them.
 */
export async function checkOrganizer() {
  const { ctx, decision } = await requireEventRole("organizer");
  if (!ctx || !decision.allowed) {
    return { ok: false as const, code: decision.allowed ? ("unauthenticated" as const) : decision.code };
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) return { ok: false as const, code: "unauthenticated" as const };
  return { ok: true as const, ctx, supabase };
}

export async function requireOrganizer() {
  const result = await checkOrganizer();
  if (result.ok) return result;
  if (result.code === "unauthenticated") redirect("/auth/sign-in");
  redirect(result.code === "mfa_required" ? "/organizer/mfa" : "/dashboard");
}
