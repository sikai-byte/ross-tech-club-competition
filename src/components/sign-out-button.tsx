"use client";

import { useState } from "react";

export function SignOutButton() {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(false);

  async function signOut() {
    setSubmitting(true);
    setError(false);
    try {
      const response = await fetch("/api/auth/sign-out", { method: "POST" });
      if (!response.ok && response.status !== 401) throw new Error("Sign-out failed.");
      window.location.assign("/auth/sign-in");
    } catch {
      setError(true);
      setSubmitting(false);
    }
  }

  return (
    <div>
      <button type="button" onClick={signOut} disabled={submitting}
        className="min-h-[44px] rounded-md border border-ross-navy px-3 py-2 text-sm font-semibold text-ross-navy disabled:opacity-50">
        {submitting ? "Signing out…" : "Sign out"}
      </button>
      {error && <p role="alert" className="mt-1 text-xs text-red-800">Could not sign out. Try again.</p>}
    </div>
  );
}
