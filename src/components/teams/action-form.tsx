"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/teams/actions";

interface ActionFormProps {
  action: (state: ActionState | null, form: FormData) => Promise<ActionState>;
  fields?: Record<string, string>;
  className?: string;
  children: React.ReactNode;
}

export function ActionForm({ action, fields = {}, className, children }: ActionFormProps) {
  const [state, formAction, pending] = useActionState(action, null);

  return (
    <form action={formAction}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <fieldset disabled={pending} className={className}>
        {children}
      </fieldset>
      {state && <ActionFeedback state={state} />}
    </form>
  );
}

export function ActionFeedback({ state }: { state: ActionState }) {
  return (
    <p
      role={state.ok ? "status" : "alert"}
      className={`mt-2 text-xs font-medium ${state.ok ? "text-emerald-800" : "text-red-800"}`}
    >
      {state.message}
    </p>
  );
}
