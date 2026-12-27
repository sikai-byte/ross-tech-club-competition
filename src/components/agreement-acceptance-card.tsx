"use client";

import { useState } from "react";

export function AgreementAcceptanceCard({ agreementId }: { agreementId: string }) {
  const [checked, setChecked] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function acceptAgreement() {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/agreements/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agreementId }),
      });
      if (!response.ok) {
        const result = await response.json();
        setError(result.message ?? "Could not record acceptance. Try again.");
        setPending(false);
        return;
      }
      window.location.reload();
    } catch {
      setError("Could not record acceptance. Check your connection and try again.");
      setPending(false);
    }
  }

  return (
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void acceptAgreement(); }}>
      <label className="flex items-start gap-2 text-sm text-ross-navy">
        <input type="checkbox" required checked={checked} onChange={(event) => setChecked(event.target.checked)}
          disabled={pending} className="mt-0.5 size-4 shrink-0 accent-ross-navy" />
        I have read and accept this version.
      </label>
      <button type="submit" disabled={!checked || pending}
        className="rounded-md bg-ross-navy px-4 py-2.5 text-sm font-bold text-white hover:bg-ross-navy-soft disabled:opacity-50">
        {pending ? "Recording…" : "Record acceptance"}
      </button>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    </form>
  );
}
