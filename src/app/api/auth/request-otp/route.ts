import { NextResponse } from "next/server";
import { z } from "zod";
import {
  evaluateOtpRequestPolicy,
  normalizeEmail,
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

  // Look up active organizer-issued judge invitation if non-UMich email.
  // Uses server-only service-role client because judge_invitations RLS denies anon reads.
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

    const { data } = await adminSupabase
      .from("judge_invitations")
      .select("id, event_id, email, status, expires_at")
      .eq("event_id", DEFAULT_EVENT_ID)
      .ilike("email", normalizedEmail)
      .eq("status", "pending")
      .maybeSingle();

    if (data) {
      judgeInvitation = {
        id: data.id,
        eventId: data.event_id,
        email: data.email,
        status: data.status,
        expiresAt: data.expires_at,
      };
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
      // Return a uniform response without sending an OTP so callers cannot enumerate
      // whether an external email address has an organizer-issued judge invitation.
      return NextResponse.json({
        sent: true,
        message: "If this address is eligible, a 6-digit verification code has been sent.",
        expiresInSeconds: 600,
        resendCooldownSeconds: 60,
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
    expiresInSeconds: 600,
    resendCooldownSeconds: 60,
  });
}
