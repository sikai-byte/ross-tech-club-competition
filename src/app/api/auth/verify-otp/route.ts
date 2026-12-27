import { NextResponse } from "next/server";
import { z } from "zod";
import { isUmichEmail, normalizeEmail } from "@/lib/auth/policy";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const verifyOtpSchema = z.object({
  email: z.string().trim().min(3).max(254),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit numeric verification code."),
});

export async function POST(request: Request) {
  const flags = getFeatureFlags();
  if (!flags.registrationEnabled) {
    return NextResponse.json(
      {
        error: "registration_not_open",
        message: "Sign-in and registration are disabled during R0 foundation review.",
      },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "invalid_json", message: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const parsed = verifyOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "invalid_code",
        message: "Enter a valid email and 6-digit numeric verification code.",
      },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      {
        error: "auth_not_configured",
        message: "Authentication backend is not configured in this environment.",
      },
      { status: 503 }
    );
  }

  const email = normalizeEmail(parsed.data.email);
  const { data: verifyData, error } = await supabase.auth.verifyOtp({
    email,
    token: parsed.data.code,
    type: "email",
  });

  if (error || !verifyData.user) {
    return NextResponse.json(
      {
        error: "invalid_or_expired_code",
        message: "Invalid or expired verification code. Request a new 6-digit code.",
      },
      { status: 401 }
    );
  }

  // Idempotently provision the user's profile and initial event role on verified sign-in.
  const adminSupabase = createServiceRoleSupabaseClient();
  if (adminSupabase) {
    const userId = verifyData.user.id;
    await adminSupabase
      .from("profiles")
      .upsert({ id: userId, email }, { onConflict: "id", ignoreDuplicates: true });

    const { data: existingRoles } = await adminSupabase
      .from("role_assignments")
      .select("role")
      .eq("event_id", DEFAULT_EVENT_ID)
      .eq("user_id", userId)
      .is("revoked_at", null);

    if (!existingRoles || existingRoles.length === 0) {
      const nowIso = new Date().toISOString();
      if (isUmichEmail(email)) {
        await adminSupabase.from("role_assignments").upsert(
          {
            event_id: DEFAULT_EVENT_ID,
            user_id: userId,
            role: "participant",
            granted_at: nowIso,
            revoked_at: null,
          },
          { onConflict: "event_id,user_id,role" }
        );
      } else {
        // Atomically claim the pending, unexpired invitation using exact citext equality
        // so concurrent organizer revocation cannot be overwritten and wildcard emails cannot match.
        const { data: claimedInvite } = await adminSupabase
          .from("judge_invitations")
          .update({
            status: "accepted",
            accepted_by: userId,
            accepted_at: nowIso,
          })
          .eq("event_id", DEFAULT_EVENT_ID)
          .eq("email", email)
          .eq("status", "pending")
          .gt("expires_at", nowIso)
          .select("id")
          .maybeSingle();

        if (claimedInvite) {
          // Clear revoked_at so replacement invitations reactivate a previously revoked judge.
          await adminSupabase.from("role_assignments").upsert(
            {
              event_id: DEFAULT_EVENT_ID,
              user_id: userId,
              role: "judge",
              granted_at: nowIso,
              revoked_at: null,
            },
            { onConflict: "event_id,user_id,role" }
          );
        }
      }
    }
  }

  return NextResponse.json({ verified: true });
}
