import { describe, expect, it } from "vitest";
import {
  evaluateOnboardingEligibility,
  evaluateOtpRequestPolicy,
  evaluateOtpVerificationPolicy,
  evaluateRoleAccess,
  hasDuplicateAccount,
  isUmichEmail,
  OTP_MAX_REQUESTS_PER_HOUR,
  OTP_MAX_VERIFY_ATTEMPTS,
  OTP_TTL_SECONDS,
} from "@/lib/auth/policy";
import { SYNTHETIC_JUDGE_INVITATION } from "@/lib/dev/synthetic-fixtures";

describe("Authentication & RBAC Policy", () => {
  describe("Unauthorized domains", () => {
    it("allows valid @umich.edu emails regardless of casing or whitespace", () => {
      expect(isUmichEmail("alex.chen.synth@umich.edu")).toBe(true);
      expect(isUmichEmail("  Alex.Chen.Synth@UMICH.EDU  ")).toBe(true);
    });

    it("rejects non-umich domains, lookalikes, subdomains, and malformed emails", () => {
      expect(isUmichEmail("student@gmail.com")).toBe(false);
      expect(isUmichEmail("student@evil.umich.edu")).toBe(false);
      expect(isUmichEmail("student@umich.edu.attacker.com")).toBe(false);
      expect(isUmichEmail("student@ross.umich.edu")).toBe(false);
      expect(isUmichEmail("not-an-email")).toBe(false);
      expect(isUmichEmail("@umich.edu")).toBe(false);
    });

    it("blocks public OTP requests from non-@umich.edu addresses without a judge invitation", () => {
      const decision = evaluateOtpRequestPolicy({
        email: "outsider@gmail.com",
        judgeInvitation: null,
      });

      expect(decision.allowed).toBe(false);
      if (!decision.allowed) {
        expect(decision.code).toBe("unauthorized_domain");
      }
    });
  });

  describe("External judge invitation restrictions", () => {
    const now = new Date("2027-01-20T12:00:00Z");

    it("allows non-@umich.edu judge with an active, unexpired organizer invitation", () => {
      const decision = evaluateOtpRequestPolicy({
        email: "External.Judge.Synth@Example.com",
        judgeInvitation: SYNTHETIC_JUDGE_INVITATION,
        now,
      });

      expect(decision).toEqual({
        allowed: true,
        accountType: "invited_judge",
        normalizedEmail: "external.judge.synth@example.com",
      });
    });

    it("rejects expired judge invitations", () => {
      const decision = evaluateOtpRequestPolicy({
        email: SYNTHETIC_JUDGE_INVITATION.email,
        judgeInvitation: {
          ...SYNTHETIC_JUDGE_INVITATION,
          expiresAt: "2027-01-19T12:00:00Z",
        },
        now,
      });

      expect(decision.allowed).toBe(false);
      if (!decision.allowed) {
        expect(decision.code).toBe("invitation_expired");
      }
    });

    it("rejects revoked judge invitations", () => {
      const decision = evaluateOtpRequestPolicy({
        email: SYNTHETIC_JUDGE_INVITATION.email,
        judgeInvitation: {
          ...SYNTHETIC_JUDGE_INVITATION,
          status: "revoked",
        },
        now,
      });

      expect(decision.allowed).toBe(false);
      if (!decision.allowed) {
        expect(decision.code).toBe("invitation_revoked");
      }
    });

    it("rejects when invitation email does not match requester email", () => {
      const decision = evaluateOtpRequestPolicy({
        email: "different.person@example.com",
        judgeInvitation: SYNTHETIC_JUDGE_INVITATION,
        now,
      });

      expect(decision.allowed).toBe(false);
      if (!decision.allowed) {
        expect(decision.code).toBe("unauthorized_domain");
      }
    });
  });

  describe("OTP cooldown and rate limits", () => {
    const now = new Date("2027-01-15T18:00:00Z");

    it("enforces 60-second resend cooldown", () => {
      const decision = evaluateOtpRequestPolicy({
        email: "alex.chen.synth@umich.edu",
        judgeInvitation: null,
        cooldown: {
          lastRequestedAt: new Date(now.getTime() - 25 * 1000),
          requestsInLastHour: 1,
        },
        now,
      });

      expect(decision.allowed).toBe(false);
      if (!decision.allowed) {
        expect(decision.code).toBe("cooldown_active");
        expect(decision.retryAfterSeconds).toBe(35);
      }
    });

    it("enforces hourly request rate limit", () => {
      const decision = evaluateOtpRequestPolicy({
        email: "alex.chen.synth@umich.edu",
        judgeInvitation: null,
        cooldown: {
          lastRequestedAt: new Date(now.getTime() - 120 * 1000),
          requestsInLastHour: OTP_MAX_REQUESTS_PER_HOUR,
        },
        now,
      });

      expect(decision.allowed).toBe(false);
      if (!decision.allowed) {
        expect(decision.code).toBe("rate_limited");
      }
    });
  });

  describe("Expired, reused, and invalid 6-digit codes", () => {
    const issuedAt = new Date("2027-01-15T18:00:00Z");

    it("accepts a fresh, unused 6-digit numeric code within 10 minutes", () => {
      const decision = evaluateOtpVerificationPolicy({
        code: "482910",
        issuedAt,
        consumedAt: null,
        failedAttempts: 0,
        now: new Date(issuedAt.getTime() + (OTP_TTL_SECONDS - 10) * 1000),
      });

      expect(decision).toEqual({ valid: true });
    });

    it("rejects codes older than 10 minutes (600 seconds)", () => {
      const decision = evaluateOtpVerificationPolicy({
        code: "482910",
        issuedAt,
        consumedAt: null,
        failedAttempts: 0,
        now: new Date(issuedAt.getTime() + (OTP_TTL_SECONDS + 1) * 1000),
      });

      expect(decision.valid).toBe(false);
      if (!decision.valid) {
        expect(decision.code).toBe("expired");
      }
    });

    it("rejects single-use code replay once consumed", () => {
      const decision = evaluateOtpVerificationPolicy({
        code: "482910",
        issuedAt,
        consumedAt: new Date(issuedAt.getTime() + 60 * 1000),
        failedAttempts: 0,
        now: new Date(issuedAt.getTime() + 120 * 1000),
      });

      expect(decision.valid).toBe(false);
      if (!decision.valid) {
        expect(decision.code).toBe("already_used");
      }
    });

    it("rejects non-6-digit codes and brute-force attempts", () => {
      const shortCode = evaluateOtpVerificationPolicy({
        code: "12345",
        issuedAt,
        consumedAt: null,
        failedAttempts: 0,
        now: issuedAt,
      });
      expect(shortCode.valid).toBe(false);
      if (!shortCode.valid) expect(shortCode.code).toBe("invalid_format");

      const bruteForce = evaluateOtpVerificationPolicy({
        code: "482910",
        issuedAt,
        consumedAt: null,
        failedAttempts: OTP_MAX_VERIFY_ATTEMPTS,
        now: issuedAt,
      });
      expect(bruteForce.valid).toBe(false);
      if (!bruteForce.valid) expect(bruteForce.code).toBe("too_many_attempts");
    });
  });

  describe("Duplicate accounts", () => {
    it("detects duplicate accounts regardless of email casing or surrounding spaces", () => {
      const existing = ["alex.chen.synth@umich.edu", "priya.patel.synth@umich.edu"];
      expect(hasDuplicateAccount("Alex.Chen.Synth@UMICH.EDU ", existing)).toBe(true);
      expect(hasDuplicateAccount("new.student.synth@umich.edu", existing)).toBe(false);
    });
  });

  describe("Privilege escalation & administrator TOTP MFA", () => {
    it("blocks unauthenticated users from any role", () => {
      const res = evaluateRoleAccess({
        isAuthenticated: false,
        activeRoles: [],
        requiredRole: "participant",
        mfaLevel: "aal1",
      });
      expect(res.allowed).toBe(false);
      if (!res.allowed) expect(res.code).toBe("unauthenticated");
    });

    it("blocks a participant from escalating to organizer or judge", () => {
      const toOrganizer = evaluateRoleAccess({
        isAuthenticated: true,
        activeRoles: ["participant"],
        requiredRole: "organizer",
        mfaLevel: "aal2",
      });
      expect(toOrganizer.allowed).toBe(false);
      if (!toOrganizer.allowed) expect(toOrganizer.code).toBe("insufficient_role");

      const toJudge = evaluateRoleAccess({
        isAuthenticated: true,
        activeRoles: ["participant"],
        requiredRole: "judge",
        mfaLevel: "aal1",
      });
      expect(toJudge.allowed).toBe(false);
      if (!toJudge.allowed) expect(toJudge.code).toBe("insufficient_role");
    });

    it("blocks an organizer without authenticator-app MFA (aal1)", () => {
      const res = evaluateRoleAccess({
        isAuthenticated: true,
        activeRoles: ["organizer"],
        requiredRole: "organizer",
        mfaLevel: "aal1",
      });
      expect(res.allowed).toBe(false);
      if (!res.allowed) expect(res.code).toBe("mfa_required");
    });

    it("allows an organizer with verified authenticator-app MFA (aal2)", () => {
      const res = evaluateRoleAccess({
        isAuthenticated: true,
        activeRoles: ["organizer"],
        requiredRole: "organizer",
        mfaLevel: "aal2",
      });
      expect(res).toEqual({ allowed: true });
    });

    it("prevents a participant from evaluating entries as a judge in the same event", () => {
      const res = evaluateRoleAccess({
        isAuthenticated: true,
        activeRoles: ["participant", "judge"],
        requiredRole: "judge",
        mfaLevel: "aal1",
      });
      expect(res.allowed).toBe(false);
      if (!res.allowed) expect(res.code).toBe("participant_judge_conflict");
    });
  });

  describe("Degree program onboarding requirement", () => {
    it("requires program declaration even after @umich.edu verification", () => {
      const undeclared = evaluateOnboardingEligibility({ programCategory: null });
      expect(undeclared.eligible).toBe(false);
      if (!undeclared.eligible) expect(undeclared.status).toBe("program_declaration_required");

      const needsReview = evaluateOnboardingEligibility({ programCategory: "other_needs_review" });
      expect(needsReview.eligible).toBe(false);
      if (!needsReview.eligible) expect(needsReview.status).toBe("organizer_review_required");

      const mba = evaluateOnboardingEligibility({ programCategory: "mba" });
      expect(mba.eligible).toBe(true);
    });

    it.each(["remote_mba", "weekend_mba"] as const)("recognizes %s as eligible", (programCategory) => {
      expect(evaluateOnboardingEligibility({ programCategory })).toEqual({
        eligible: true,
        status: "eligible_self_declared",
      });
    });
  });
});
