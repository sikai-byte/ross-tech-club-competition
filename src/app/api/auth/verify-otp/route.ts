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
        message: "Email sign-in is not enabled for this environment.",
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

  const adminSupabase = createServiceRoleSupabaseClient();
  if (!adminSupabase) {
    return NextResponse.json({
      error: "auth_not_configured",
      message: "Authentication backend is not configured in this environment.",
    }, { status: 503 });
  }

  const requestedEmail = normalizeEmail(parsed.data.email);
  const { data: verifyData, error } = await supabase.auth.verifyOtp({
    email: requestedEmail,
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

  const rejectSignIn = async (status: 403 | 503) => {
    await supabase.auth.signOut({ scope: "local" });
    return NextResponse.json({
      error: status === 403 ? "invitation_required" : "account_setup_failed",
      message: status === 403
        ? "An active organizer-issued invitation is required."
        : "Unable to finish signing in. Request a new code and try again.",
    }, { status });
  };

  const email = normalizeEmail(verifyData.user.email ?? "");
  if (!email || email !== requestedEmail || !verifyData.user.email_confirmed_at) {
    return rejectSignIn(403);
  }

  const userId = verifyData.user.id;
  const { error: profileError } = await adminSupabase.from("profiles")
    .upsert({ id: userId, email }, { onConflict: "id", ignoreDuplicates: true });
  if (profileError) return rejectSignIn(503);

  const { data: existingRoles, error: roleError } = await adminSupabase.from("role_assignments")
    .select("role").eq("event_id", DEFAULT_EVENT_ID).eq("user_id", userId).is("revoked_at", null);
  if (roleError) return rejectSignIn(503);

  let isParticipant = existingRoles?.some(({ role }) => role === "participant") ?? false;
  if (isUmichEmail(email) && !existingRoles?.length) {
    const { data: assigned, error: assignError } = await adminSupabase.from("role_assignments")
      .upsert({ event_id: DEFAULT_EVENT_ID, user_id: userId, role: "participant" },
        { onConflict: "event_id,user_id,role", ignoreDuplicates: true })
      .select("role").maybeSingle();
    if (assignError) return rejectSignIn(503);
    isParticipant = assigned?.role === "participant";
  } else if (!isUmichEmail(email) && !existingRoles?.some(({ role }) => role === "judge" || role === "organizer")) {
    const { data: accepted, error: inviteError } = await adminSupabase.rpc("accept_judge_invitation", {
      p_event_id: DEFAULT_EVENT_ID,
      p_user_id: userId,
      p_email: email,
    });
    if (inviteError) return rejectSignIn(503);
    if (!accepted) return rejectSignIn(403);
  }

  const { data: profile, error: loadError } = await adminSupabase.from("profiles")
    .select("onboarding_completed_at").eq("id", userId).single();
  if (loadError || !profile) return rejectSignIn(503);

  return NextResponse.json({
    verified: true,
    redirectTo: isParticipant && !profile.onboarding_completed_at ? "/onboarding" : "/dashboard",
  });
}
