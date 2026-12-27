"use client";

import { useState } from "react";
import { Mail, ShieldAlert, KeyRound } from "lucide-react";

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

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();

      if (!response.ok) {
        setErrorMessage(data.message ?? "Unable to send verification code.");
        return;
      }

      setStatusMessage(
        "A 6-digit single-use verification code has been sent. It expires in 10 minutes."
      );
      setStep("verify");
    } catch {
      setErrorMessage("Network error while requesting verification code.");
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
        body: JSON.stringify({ email, code }),
      });
      const data = await response.json();

      if (!response.ok) {
        setErrorMessage(data.message ?? "Invalid or expired verification code.");
        return;
      }

      window.location.href = "/dashboard";
    } catch {
      setErrorMessage("Network error while verifying code.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md rounded-xl border border-surface-border bg-white p-6 shadow-card sm:p-8">
      <div className="flex items-center gap-2 text-ross-navy">
        <KeyRound className="h-5 w-5" aria-hidden="true" />
        <h1 className="text-xl font-bold tracking-tight">Sign in with Email Code</h1>
      </div>

      <p className="mt-2 text-sm leading-relaxed text-ink-muted">
        Passwordless 6-digit verification code via Supabase Auth. Students must use a verified{" "}
        <code className="font-mono text-xs">@umich.edu</code> email. External judges sign in using
        an organizer-issued invitation.
      </p>

      {!registrationEnabled && (
        <div
          role="status"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-ross-maize-tint p-3.5 text-xs text-ross-navy"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            <strong>R0 Foundation Preview:</strong> Public registration and email delivery are
            disabled until organizer review and R1 launch approval.
          </p>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800"
        >
          {errorMessage}
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900"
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
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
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
                className="w-full rounded-md border border-surface-border bg-white py-2.5 pl-9 pr-3 text-sm text-ink placeholder:text-slate-400 disabled:cursor-not-allowed disabled:bg-surface-muted"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={!registrationEnabled || submitting}
            className="w-full rounded-md bg-ross-navy px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-ross-navy-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Sending 6-digit code..." : "Send 6-digit verification code"}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4">
          <div>
            <label htmlFor="otp-code" className="block text-sm font-semibold text-ross-navy">
              6-digit verification code
            </label>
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
              className="mt-1.5 w-full rounded-md border border-surface-border bg-white px-3 py-2.5 font-mono text-center text-lg tracking-[0.4em] text-ink disabled:bg-surface-muted"
            />
          </div>

          <button
            type="submit"
            disabled={!registrationEnabled || submitting || code.length !== 6}
            className="w-full rounded-md bg-ross-navy px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-ross-navy-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Verifying..." : "Verify code & sign in"}
          </button>

          <button
            type="button"
            onClick={() => {
              setStep("email");
              setCode("");
              setErrorMessage(null);
            }}
            className="w-full text-center text-xs font-medium text-ink-muted underline underline-offset-4 hover:text-ross-navy"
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
