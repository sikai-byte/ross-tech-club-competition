import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { evaluateRoleAccess } from "@/lib/auth/policy";
import { cookies } from "next/headers";
import { createServerSupabaseClient, isServerSupabaseConfigured } from "@/lib/supabase/server";
import { SYNTHETIC_PROFILES } from "@/lib/dev/synthetic-fixtures";
import type { MfaLevel, RoleType } from "@/lib/domain/types";

export interface AuthenticatedContext {
  userId: string;
  email: string;
  roles: RoleType[];
  mfaLevel: MfaLevel;
  synthetic?: true;
}

export const SYNTHETIC_SIGN_OUT_COOKIE = "p02-preview-signed-out";

/**
 * Loads the authenticated user, their server-side active event roles, and their Supabase MFA AAL level.
 * Never trusts client-provided role headers, query params, or cookies.
 */
export async function getAuthenticatedContext(
  eventId: string = DEFAULT_EVENT_ID
): Promise<AuthenticatedContext | null> {
  if (process.env.NODE_ENV !== "production" && process.env.DEV_SYNTHETIC_SESSION === "true"
      && !isServerSupabaseConfigured() && eventId === DEFAULT_EVENT_ID) {
    const profile = SYNTHETIC_PROFILES[0];
    if (profile && !(await cookies()).has(SYNTHETIC_SIGN_OUT_COOKIE)) {
      return { userId: profile.id, email: profile.email, roles: ["participant"], mfaLevel: "aal1", synthetic: true };
    }
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return null;

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user || !user.email) {
    return null;
  }

  const [{ data: aalData }, { data: roleRows }] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase
      .from("role_assignments")
      .select("role")
      .eq("event_id", eventId)
      .eq("user_id", user.id)
      .is("revoked_at", null),
  ]);

  const mfaLevel: MfaLevel = aalData?.currentLevel === "aal2" ? "aal2" : "aal1";
  const roles: RoleType[] = (roleRows ?? []).map((row) => row.role as RoleType);

  return {
    userId: user.id,
    email: user.email,
    roles,
    mfaLevel,
  };
}

export async function requireEventRole(
  requiredRole: RoleType,
  eventId: string = DEFAULT_EVENT_ID
) {
  const ctx = await getAuthenticatedContext(eventId);
  const decision = evaluateRoleAccess({
    isAuthenticated: ctx !== null,
    activeRoles: ctx?.roles ?? [],
    requiredRole,
    mfaLevel: ctx?.mfaLevel ?? "aal1",
  });

  return { ctx, decision };
}
