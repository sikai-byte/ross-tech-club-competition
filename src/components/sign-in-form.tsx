"use client";

import { useEffect, useState } from "react";
import { Check, KeyRound, Mail, ShieldAlert } from "lucide-react";
import { OTP_RESEND_COOLDOWN_SECONDS } from "@/lib/auth/policy";

interface SignInFormProps {
  registrationEnabled: boolean;
}

export function SignInForm({ registrationEnabled }: SignInFormProps) {
  const [step, setStep] = useState<"email" | "verify">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    if (!resendAt) return;
    const update = () => {
      const seconds = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setRemaining(seconds);
      if (seconds === 0) setResendAt(0);
    };
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  function startResendTimer(seconds: number) {
    setRemaining(seconds);
    setResendAt(Date.now() + seconds * 1000);
  }

  async function handleRequestOtp(e?: React.FormEvent) {
    e?.preventDefault();
    const cleanedEmail = email.trim();
    setEmail(cleanedEmail);
    setErrorMessage(null);
    setStatusMessage(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanedEmail }),
      });
      const data = await response.json();

      if (!response.ok) {
        if (response.status === 429 && typeof data.retryAfterSeconds === "number") {
          startResendTimer(data.retryAfterSeconds);
        }
        setErrorMessage(data.message ?? "Unable to send verification code. Please try again.");
        return;
      }

      setStatusMessage(
        `If this address is eligible, a 6-digit code will arrive at ${cleanedEmail}. It expires in 10 minutes.`
      );
      startResendTimer(data.resendCooldownSeconds ?? OTP_RESEND_COOLDOWN_SECONDS);
      setCode("");
      setStep("verify");
    } catch {
      setErrorMessage("Network error while requesting verification code. Check your connection and retry.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), code }),
      });
      const data = await response.json();

      if (!response.ok) {
        setErrorMessage(
          data.message ?? "Invalid or expired verification code. Request a new code or re-enter it."
        );
        return;
      }

      setStatusMessage("Verified—redirecting…");
      window.location.href = data.redirectTo ?? "/dashboard";
    } catch {
      setErrorMessage("Network error while verifying code. Your code is still here—try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md rounded-xl border border-surface-border bg-white p-6 shadow-card sm:p-8">
      {/* Visible 2-step progress — Zeigarnik & Goal-Gradient Effect */}
      <ol
        aria-label="Sign-in progress"
        className="mb-5 flex items-center gap-2 text-xs font-semibold"
      >
        <li className="flex items-center gap-1.5 text-ross-navy">
          <span
            className={`flex h-5 w-5 items-center justify-center rounded-full font-mono text-[11px] ${
              step === "verify"
                ? "bg-ross-navy text-ross-maize"
                : "bg-ross-maize text-ross-navy"
            }`}
          >
            {step === "verify" ? <Check className="h-3 w-3" aria-hidden="true" /> : "1"}
          </span>
          <span>Email</span>
        </li>
        <li aria-hidden="true" className="h-px flex-1 bg-surface-border" />
        <li
          className={`flex items-center gap-1.5 ${
            step === "verify" ? "text-ross-navy" : "text-ink-muted"
          }`}
        >
          <span
            className={`flex h-5 w-5 items-center justify-center rounded-full font-mono text-[11px] ${
              step === "verify"
                ? "bg-ross-maize text-ross-navy"
                : "bg-surface-muted text-ink-muted"
            }`}
          >
            2
          </span>
          <span>6-digit code</span>
        </li>
      </ol>

      <div className="flex items-center gap-2 text-ross-navy">
        <KeyRound className="h-5 w-5 shrink-0" aria-hidden="true" />
        <h1 className="font-display text-xl font-bold tracking-tight">Sign in with Email Code</h1>
      </div>

      <p className="mt-2 text-sm leading-relaxed text-ink-muted">
        Enter your email to get a 6-digit sign-in code. Students must use an{" "}
        <code className="font-mono text-xs text-ross-navy">@umich.edu</code> address. External judges need an
        organizer-issued invitation.
      </p>

      {!registrationEnabled && (
        <div
          role="status"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-ross-maize-tint p-3.5 text-xs text-ross-navy"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            <strong>Email sign-in is disabled.</strong> It will be available when organizers enable it.
          </p>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs font-medium text-red-800"
        >
          {errorMessage}
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className="mt-4 break-words rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-medium text-emerald-900"
        >
          {statusMessage}
        </div>
      )}

      {step === "email" ? (
        <form onSubmit={handleRequestOtp} className="mt-6 space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-semibold text-ross-navy">
              Email address
            </label>
            <div className="relative mt-1.5">
              <Mail
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder="uniqname@umich.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={!registrationEnabled || submitting}
                aria-describedby="email-hint"
                className="min-h-[46px] w-full rounded-md border border-surface-border bg-white pl-10 pr-3.5 text-sm text-ink placeholder:text-slate-400 disabled:cursor-not-allowed disabled:bg-surface-muted"
              />
            </div>
            <p id="email-hint" className="mt-1.5 text-xs text-ink-muted">
              Single-use code expires in 10 minutes. No password required.
            </p>
          </div>

          <button
            type="submit"
            disabled={!registrationEnabled || submitting}
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-md bg-ross-navy px-4 text-sm font-semibold text-white transition-colors hover:bg-ross-navy-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Sending 6-digit code..." : "Send 6-digit verification code"}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4">
          <p className="break-all text-sm text-ink-muted">Email: {email}</p>
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="otp-code" className="block text-sm font-semibold text-ross-navy">
                6-digit verification code
              </label>
              <span className="font-mono text-xs tabular-nums text-ink-muted">
                {code.length}/6 digits
              </span>
            </div>
            <input
              id="otp-code"
              name="code"
              type="text"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              required
              autoComplete="one-time-code"
              placeholder="123456"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              disabled={!registrationEnabled || submitting}
              className="mt-1.5 min-h-[50px] w-full rounded-md border border-surface-border bg-white px-3.5 text-center font-mono text-xl tabular-nums tracking-[0.4em] text-ink disabled:bg-surface-muted"
            />
          </div>

          <button
            type="submit"
            disabled={!registrationEnabled || submitting || code.length !== 6}
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-md bg-ross-navy px-4 text-sm font-semibold text-white transition-colors hover:bg-ross-navy-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Verifying..." : "Verify code & sign in"}
          </button>

          <button
            type="button"
            disabled={!registrationEnabled || submitting || remaining > 0}
            onClick={() => void handleRequestOtp()}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-md border border-ross-navy px-4 text-sm font-semibold text-ross-navy disabled:opacity-50"
          >
            {remaining > 0 ? `Resend code in ${remaining}s` : "Resend code"}
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              setStep("email");
              setCode("");
              setErrorMessage(null);
              setStatusMessage(null);
            }}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-md text-xs font-medium text-ink-muted underline underline-offset-4 transition-colors hover:bg-surface-muted hover:text-ross-navy"
          >
            Use a different email address
          </button>
        </form>
      )}

      <p className="mt-6 border-t border-surface-border pt-4 text-xs leading-relaxed text-ink-muted">
        Not an official University of Michigan SSO service. Email verification confirms address
        ownership only—students declare their Ross degree program during onboarding. Organizers must
        enroll authenticator-app MFA.
      </p>
    </div>
  );
}
