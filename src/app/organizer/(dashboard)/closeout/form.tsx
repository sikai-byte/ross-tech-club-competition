"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";

export function CloseoutForm({ action, children }: { action: string; children: ReactNode }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error?: true } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    setPending(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/closeout/organizer", { method: "POST", body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not save this closeout change.");
      setFeedback({ message: "Saved." });
      router.refresh();
    } catch (error) {
      setFeedback({ message: error instanceof Error ? error.message : "Could not save this closeout change.", error: true });
    } finally {
      setPending(false);
    }
  }

  return (
    <form action="/api/closeout/organizer" method="post" encType="multipart/form-data" onSubmit={submit}>
      <input type="hidden" name="action" value={action} />
      <fieldset disabled={pending} className="min-w-0 space-y-3">
        {children}
      </fieldset>
      <p role={feedback?.error ? "alert" : "status"} className={`mt-1 text-sm ${feedback?.error ? "text-red-800" : "text-ink-muted"}`}>
        {pending ? "Saving…" : feedback?.message}
      </p>
    </form>
  );
}
