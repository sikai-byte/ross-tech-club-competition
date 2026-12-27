"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import type { Round1Role } from "@/lib/round1/server";

export function Round1Form({ role, action, children, className }: {
  role: Round1Role; action: string; children: ReactNode; className?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  function clearAnonymityConfirmation(form: HTMLFormElement) {
    const field = form.elements.namedItem("anonymity_confirmed");
    if (field instanceof HTMLInputElement) field.checked = false;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = (event.nativeEvent as SubmitEvent).submitter;
    const selectedAction = button instanceof HTMLButtonElement && button.value ? button.value : action;
    const body = new FormData(form);
    body.set("action", selectedAction);
    setPending(true);
    setFailed(false);
    setMessage("");
    try {
      const response = await fetch(`/api/round1/${role}`, { method: "POST", body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not save this change.");
      for (const field of form.querySelectorAll<HTMLInputElement>('input[type="file"]')) field.value = "";
      if (action === "submit_paper") clearAnonymityConfirmation(form);
      setMessage("Saved.");
      router.refresh();
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : "Could not save this change.");
    } finally {
      setPending(false);
    }
  }

  return <form method="post" onSubmit={submit} className={className} onChange={event => {
    if (action === "submit_paper" && event.target instanceof HTMLInputElement && event.target.type === "file") {
      clearAnonymityConfirmation(event.currentTarget);
    }
  }}>
    <fieldset disabled={pending} className="min-w-0 space-y-3">{children}</fieldset>
    <p role={failed ? "alert" : "status"} className={`mt-1 text-sm ${failed ? "font-semibold text-red-800" : "text-ink-muted"}`}>
      {pending ? "Saving…" : message}
    </p>
  </form>;
}
