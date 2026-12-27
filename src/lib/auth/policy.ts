import type { JudgeInvitation, MfaLevel, RoleType, UserProfile } from "@/lib/domain/types";

export const ALLOWED_STUDENT_DOMAIN = "umich.edu";
export const OTP_CODE_LENGTH = 6;
export const OTP_TTL_SECONDS = 600; // 10 minutes
export const OTP_RESEND_COOLDOWN_SECONDS = 60;
export const OTP_MAX_REQUESTS_PER_HOUR = 5;
export const OTP_MAX_VERIFY_ATTEMPTS = 5;

const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SIX_DIGIT_OTP_REGEX = /^\d{6}$/;

export function normalizeEmail(rawEmail: string): string {
  return rawEmail.trim().toLowerCase();
}

export function isValidEmailSyntax(rawEmail: string): boolean {
  const email = normalizeEmail(rawEmail);
  return BASIC_EMAIL_REGEX.test(email) && email.length <= 254;
}

/**
 * Strictly matches @umich.edu (exact domain, rejecting lookalike or subdomain bypasses).
 */
export function isUmichEmail(rawEmail: string): boolean {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmailSyntax(email)) return false;
  const parts = email.split("@");
  if (parts.length !== 2) return false;
  const [localPart, domain] = parts;
  return Boolean(localPart) && domain === ALLOWED_STUDENT_DOMAIN;
}

export interface OtpCooldownState {
  lastRequestedAt: Date | null;
  requestsInLastHour: number;
}

export type OtpRequestDecision =
  | { allowed: true; accountType: "student" | "invited_judge"; normalizedEmail: string }
  | {
      allowed: false;
      code:
        | "invalid_email"
        | "unauthorized_domain"
        | "invitation_expired"
        | "invitation_revoked"
        | "cooldown_active"
        | "rate_limited";
      message: string;
      retryAfterSeconds?: number;
    };

/**
 * Server-side gate before requesting a Supabase 6-digit email OTP.
 * - Public student sign-up/sign-in is restricted to @umich.edu.
 * - Non-university emails are allowed ONLY with an active, unexpired organizer-issued judge invitation.
 * - Enforces resend cooldown and hourly rate limits.
 */
export function evaluateOtpRequestPolicy(params: {
  email: string;
  judgeInvitation: JudgeInvitation | null;
  cooldown?: OtpCooldownState;
  now?: Date;
}): OtpRequestDecision {
  const now = params.now ?? new Date();
  const normalizedEmail = normalizeEmail(params.email);

  if (!isValidEmailSyntax(normalizedEmail)) {
    return {
      allowed: false,
      code: "invalid_email",
      message: "Enter a valid email address.",
    };
  }

  if (params.cooldown) {
    if (params.cooldown.requestsInLastHour >= OTP_MAX_REQUESTS_PER_HOUR) {
      return {
        allowed: false,
        code: "rate_limited",
        message: "Too many verification code requests. Wait before requesting another code.",
        retryAfterSeconds: 3600,
      };
    }

    if (params.cooldown.lastRequestedAt) {
      const elapsedSeconds = Math.floor(
        (now.getTime() - params.cooldown.lastRequestedAt.getTime()) / 1000
      );
      if (elapsedSeconds < OTP_RESEND_COOLDOWN_SECONDS) {
        const retryAfterSeconds = OTP_RESEND_COOLDOWN_SECONDS - Math.max(0, elapsedSeconds);
        return {
          allowed: false,
          code: "cooldown_active",
          message: `Please wait ${retryAfterSeconds}s before requesting a new code.`,
          retryAfterSeconds,
        };
      }
    }
  }

  if (isUmichEmail(normalizedEmail)) {
    return {
      allowed: true,
      accountType: "student",
      normalizedEmail,
    };
  }

  // Non-university emails require an active organizer-issued judge invitation.
  const invitation = params.judgeInvitation;
  if (!invitation || normalizeEmail(invitation.email) !== normalizedEmail) {
    return {
      allowed: false,
      code: "unauthorized_domain",
      message:
        "Public sign-in requires a verified @umich.edu email. External judges must use an organizer-issued invitation.",
    };
  }

  if (invitation.status === "revoked" || invitation.status === "declined") {
    return {
      allowed: false,
      code: "invitation_revoked",
      message: "This judge invitation is no longer active. Contact the organizing committee.",
    };
  }

  const expiresAt = new Date(invitation.expiresAt);
  if (invitation.status === "expired" || now.getTime() > expiresAt.getTime()) {
    return {
      allowed: false,
      code: "invitation_expired",
      message: "This judge invitation has expired. Ask an organizer to issue a new invitation.",
    };
  }

  return {
    allowed: true,
    accountType: "invited_judge",
    normalizedEmail,
  };
}

export type OtpVerificationDecision =
  | { valid: true }
  | {
      valid: false;
      code: "invalid_format" | "already_used" | "expired" | "too_many_attempts";
      message: string;
    };

/**
 * Enforces 6-digit single-use OTP verification rules (10-minute TTL, max attempts).
 */
export function evaluateOtpVerificationPolicy(params: {
  code: string;
  issuedAt: Date;
  expiresAt?: Date;
  consumedAt: Date | null;
  failedAttempts: number;
  now?: Date;
}): OtpVerificationDecision {
  const now = params.now ?? new Date();
  const trimmed = params.code.trim();

  if (!SIX_DIGIT_OTP_REGEX.test(trimmed)) {
    return {
      valid: false,
      code: "invalid_format",
      message: "Enter the 6-digit numeric verification code.",
    };
  }

  if (params.failedAttempts >= OTP_MAX_VERIFY_ATTEMPTS) {
    return {
      valid: false,
      code: "too_many_attempts",
      message: "Too many invalid attempts. Request a new verification code.",
    };
  }

  if (params.consumedAt !== null) {
    return {
      valid: false,
      code: "already_used",
      message: "This verification code has already been used. Request a new code.",
    };
  }

  const effectiveExpiry =
    params.expiresAt ?? new Date(params.issuedAt.getTime() + OTP_TTL_SECONDS * 1000);

  if (now.getTime() > effectiveExpiry.getTime()) {
    return {
      valid: false,
      code: "expired",
      message: "This verification code has expired (codes are valid for 10 minutes).",
    };
  }

  return { valid: true };
}

/**
 * Duplicate account guard: detects existing accounts regardless of email casing/whitespace.
 */
export function hasDuplicateAccount(candidateEmail: string, existingEmails: string[]): boolean {
  const normalized = normalizeEmail(candidateEmail);
  return existingEmails.some((existing) => normalizeEmail(existing) === normalized);
}

export type RoleAccessDecision =
  | { allowed: true }
  | {
      allowed: false;
      code: "unauthenticated" | "insufficient_role" | "mfa_required" | "participant_judge_conflict";
      message: string;
    };

/**
 * Server-side RBAC check.
 * - Never trusts client-provided roles.
 * - Organizers MUST hold authenticator-app MFA (aal2).
 * - Participants cannot simultaneously hold judge access for the same event.
 */
export function evaluateRoleAccess(params: {
  isAuthenticated: boolean;
  activeRoles: RoleType[];
  requiredRole: RoleType;
  mfaLevel: MfaLevel;
}): RoleAccessDecision {
  if (!params.isAuthenticated) {
    return {
      allowed: false,
      code: "unauthenticated",
      message: "Sign in to continue.",
    };
  }

  const hasRole = params.activeRoles.includes(params.requiredRole);
  if (!hasRole) {
    return {
      allowed: false,
      code: "insufficient_role",
      message: `Access denied: ${params.requiredRole} role required.`,
    };
  }

  if (params.requiredRole === "judge" && params.activeRoles.includes("participant")) {
    return {
      allowed: false,
      code: "participant_judge_conflict",
      message: "Participants cannot evaluate competition entries in the same event.",
    };
  }

  if (params.requiredRole === "organizer" && params.mfaLevel !== "aal2") {
    return {
      allowed: false,
      code: "mfa_required",
      message: "Authenticator-app MFA (AAL2) is required for organizer access.",
    };
  }

  return { allowed: true };
}

export type OnboardingEligibilityStatus =
  | { eligible: true; status: "eligible_self_declared" }
  | { eligible: false; status: "program_declaration_required" | "organizer_review_required"; message: string };

/**
 * University email verification does NOT establish Ross enrollment.
 * Students must declare their degree program during onboarding for eligibility verification.
 */
export function evaluateOnboardingEligibility(profile: Pick<UserProfile, "programCategory">): OnboardingEligibilityStatus {
  if (!profile.programCategory) {
    return {
      eligible: false,
      status: "program_declaration_required",
      message: "Declare your degree program during onboarding to establish eligibility.",
    };
  }

  if (profile.programCategory === "other_needs_review") {
    return {
      eligible: false,
      status: "organizer_review_required",
      message: "Your declared program requires organizer eligibility review.",
    };
  }

  return {
    eligible: true,
    status: "eligible_self_declared",
  };
}
