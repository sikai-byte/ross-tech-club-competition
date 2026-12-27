import { NextResponse } from "next/server";
import { z } from "zod";
import {
  evaluateOtpRequestPolicy,
  normalizeEmail,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_TTL_SECONDS,
  type OtpCooldownState,
} from "@/lib/auth/policy";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/admin";
import type { JudgeInvitation } from "@/lib/domain/types";

const requestOtpSchema = z.object({
  email: z.string().trim().min(3).max(254),
});

// In-memory per-instance cooldown guard (pairs with Supabase Auth rate limits in supabase/config.toml).
const otpRequestLog = new Map<string, number[]>();

function getCooldownState(normalizedEmail: string, nowMs: number): OtpCooldownState {
  const oneHourAgo = nowMs - 3600 * 1000;
  const recent = (otpRequestLog.get(normalizedEmail) ?? []).filter((ts) => ts >= oneHourAgo);
  otpRequestLog.set(normalizedEmail, recent);

  const lastTs = recent.length > 0 ? recent[recent.length - 1] : undefined;
  return {
    lastRequestedAt: lastTs !== undefined ? new Date(lastTs) : null,
    requestsInLastHour: recent.length,
  };
}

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

  const parsed = requestOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_email", message: "Enter a valid email address." },
      { status: 400 }
    );
  }

  const normalizedEmail = normalizeEmail(parsed.data.email);
  const now = new Date();
  const cooldown = getCooldownState(normalizedEmail, now.getTime());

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

  // Look up active organizer-issued judge invitation or existing active judge role for non-UMich email.
  // Uses server-only service-role client because judge_invitations RLS denies anon reads.
  // Uses exact .eq() against citext email (never .ilike, which allows %/_ wildcard matching).
  let judgeInvitation: JudgeInvitation | null = null;
  if (!normalizedEmail.endsWith("@umich.edu")) {
    const adminSupabase = createServiceRoleSupabaseClient();
    if (!adminSupabase) {
      return NextResponse.json(
        {
          error: "auth_not_configured",
          message: "External judge invitation lookup is not configured in this environment.",
        },
        { status: 503 }
      );
    }

    // Check active judge role first so an old expired pending invitation never blocks a returning active judge.
    const { data: existingProfile } = await adminSupabase
      .from("profiles")
      .select("id")
      .eq("email", normalizedEmail)
      .maybeSingle();

    if (existingProfile) {
      const { data: activeJudgeRole } = await adminSupabase
        .from("role_assignments")
        .select("id")
        .eq("event_id", DEFAULT_EVENT_ID)
        .eq("user_id", existingProfile.id)
        .eq("role", "judge")
        .is("revoked_at", null)
        .maybeSingle();

      if (activeJudgeRole) {
        judgeInvitation = {
          id: activeJudgeRole.id,
          eventId: DEFAULT_EVENT_ID,
          email: normalizedEmail,
          status: "accepted",
          expiresAt: new Date(now.getTime() + 3600 * 1000).toISOString(),
        };
      }
    }

    if (!judgeInvitation) {
      const { data: pendingInvite } = await adminSupabase
        .from("judge_invitations")
        .select("id, event_id, email, status, expires_at")
        .eq("event_id", DEFAULT_EVENT_ID)
        .eq("email", normalizedEmail)
        .eq("status", "pending")
        .gt("expires_at", now.toISOString())
        .maybeSingle();

      if (pendingInvite) {
        judgeInvitation = {
          id: pendingInvite.id,
          eventId: pendingInvite.event_id,
          email: pendingInvite.email,
          status: pendingInvite.status,
          expiresAt: pendingInvite.expires_at,
        };
      }
    }
  }

  const decision = evaluateOtpRequestPolicy({
    email: normalizedEmail,
    judgeInvitation,
    cooldown,
    now,
  });

  if (!decision.allowed) {
    if (
      decision.code === "unauthorized_domain" ||
      decision.code === "invitation_expired" ||
      decision.code === "invitation_revoked"
    ) {
      // Record cooldown identically to sent requests so repeat calls cannot distinguish
      // invited external judges from uninvited addresses via 429 vs 200 timing/status.
      const history = otpRequestLog.get(normalizedEmail) ?? [];
      history.push(now.getTime());
      otpRequestLog.set(normalizedEmail, history);

      return NextResponse.json({
        sent: true,
        message: "If this address is eligible, a 6-digit verification code has been sent.",
        expiresInSeconds: OTP_TTL_SECONDS,
        resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      });
    }

    const status =
      decision.code === "cooldown_active" || decision.code === "rate_limited"
        ? 429
        : 400;

    return NextResponse.json(
      {
        error: decision.code,
        message: decision.message,
        retryAfterSeconds: decision.retryAfterSeconds,
      },
      { status }
    );
  }

  const { error } = await supabase.auth.signInWithOtp({
    email: decision.normalizedEmail,
    options: {
      shouldCreateUser: true,
    },
  });

  if (error) {
    return NextResponse.json(
      {
        error: "otp_send_failed",
        message: "Unable to send verification code right now. Please try again shortly.",
      },
      { status: 500 }
    );
  }

  const history = otpRequestLog.get(decision.normalizedEmail) ?? [];
  history.push(now.getTime());
  otpRequestLog.set(decision.normalizedEmail, history);

  return NextResponse.json({
    sent: true,
    message: "If this address is eligible, a 6-digit verification code has been sent.",
    expiresInSeconds: OTP_TTL_SECONDS,
    resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
  });
}
