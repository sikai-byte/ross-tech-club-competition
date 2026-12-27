"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { buttonClass, cardClass, inputClass, secondaryButtonClass } from "@/components/organizer/ui";

type State =
  | { step: "loading" }
  | { step: "start" }
  | { step: "verify"; factorId: string; qrCode?: string; secret?: string };

export function MfaForm() {
  const [state, setState] = useState<State>({ step: "loading" });
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    createBrowserSupabaseClient()
      .auth.mfa.listFactors()
      .then(({ data, error: listError }) => {
        if (listError) setError(listError.message);
        const factor = data?.totp[0];
        setState(factor ? { step: "verify", factorId: factor.id } : { step: "start" });
      });
  }, []);

  async function enroll() {
    setBusy(true);
    setError(null);
    const supabase = createBrowserSupabaseClient();
    // An abandoned setup leaves an unverified factor that would block a new one.
    const { data: factors } = await supabase.auth.mfa.listFactors();
    for (const factor of factors?.all ?? []) {
      if (factor.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: factor.id });
    }
    const { data, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: "totp" });
    setBusy(false);
    if (enrollError) return setError(enrollError.message);
    setState({ step: "verify", factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (state.step !== "verify") return;
    setBusy(true);
    setError(null);
    const { error: verifyError } = await createBrowserSupabaseClient().auth.mfa.challengeAndVerify({
      factorId: state.factorId,
      code,
    });
    if (verifyError) {
      setBusy(false);
      return setError(verifyError.message);
    }
    window.location.assign("/organizer");
  }

  return (
    <div className={`mx-auto max-w-md ${cardClass}`}>
      <h1 className="text-xl font-bold text-ross-navy">Organizer verification</h1>
      <p className="mt-2 text-sm text-ink-muted">
        Organizer access requires a code from an authenticator app.
      </p>
      {error && (
        <p role="alert" className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}
      {state.step === "loading" && <p className="mt-4 text-sm text-ink-muted">Loading…</p>}
      {state.step === "start" && (
        <button type="button" onClick={enroll} disabled={busy} className={`mt-4 ${buttonClass}`}>
          Set up authenticator app
        </button>
      )}
      {state.step === "verify" && (
        <form onSubmit={verify} className="mt-4 space-y-3">
          {state.qrCode && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- Supabase returns an inline SVG data URI. */}
              <img src={state.qrCode} alt="Authenticator setup QR code" className="mx-auto h-44 w-44" />
              <p className="break-all text-xs text-ink-muted">
                Or enter this key: <code className="font-mono">{state.secret}</code>
              </p>
            </>
          )}
          <label className="block text-sm font-semibold text-ross-navy">
            6-digit code
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className={`mt-1 ${inputClass}`}
            />
          </label>
          <button type="submit" disabled={busy || code.length !== 6} className={secondaryButtonClass}>
            Verify
          </button>
        </form>
      )}
    </div>
  );
}
