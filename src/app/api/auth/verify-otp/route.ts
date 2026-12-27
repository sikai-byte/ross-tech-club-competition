import { NextResponse } from "next/server";
import { z } from "zod";
import { normalizeEmail } from "@/lib/auth/policy";
import { getFeatureFlags } from "@/lib/config/feature-flags";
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
  const { error } = await supabase.auth.verifyOtp({
    email,
    token: parsed.data.code,
    type: "email",
  });

  if (error) {
    return NextResponse.json(
      {
        error: "invalid_or_expired_code",
        message: "Invalid or expired verification code. Request a new 6-digit code.",
      },
      { status: 401 }
    );
  }

  return NextResponse.json({ verified: true });
}
