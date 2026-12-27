"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ActionFeedback } from "@/components/teams/action-form";
import { buttonClass, Card, inputClass, labelClass } from "@/components/teams/ui";
import { createTeam } from "@/lib/teams/actions";

export function CreateTeamForm({
  teamId,
  closed,
  directory,
}: {
  teamId: string | null;
  closed: boolean;
  directory: boolean;
}) {
  const [state, action, pending] = useActionState(createTeam, null);
  if (teamId) {
    if (state?.teamId !== teamId) return null;
    return (
      <div>
        <ActionFeedback state={state} />
        {!!state.warnings?.length && (
          <ul role="alert" className="mt-2 list-disc pl-5 text-sm text-amber-900">
            {state.warnings.map((warning) => <li key={warning}>{warning}</li>)}
          </ul>
        )}
      </div>
    );
  }
  if (closed) return null;

  return (
    <Card title="Create a team">
      <p className="text-sm text-ink-muted">
        You become the captain. Teams need four members to register.
        {directory && (
          <>
            {" Or "}
            <Link href="/find-teammates" className="font-semibold text-ross-navy underline">
              find a team to join
            </Link>
            .
          </>
        )}
      </p>
      <form action={action}>
        <fieldset disabled={pending} className="space-y-4">
          <label className={labelClass}>
            Team name
            <input name="name" required maxLength={80} className={inputClass} />
          </label>
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-ross-navy">
              Teammate @umich.edu emails (optional)
            </legend>
            <p className="text-xs text-ink-muted">Invite up to three teammates now, or add them later.</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {[1, 2, 3].map((number) => (
                <label key={number} className={labelClass}>
                  Teammate {number}
                  <input name="teammateEmail" type="email" maxLength={254} className={inputClass} />
                </label>
              ))}
            </div>
          </fieldset>
          {directory && (
            <label className="flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" name="discoverable" />
              Show in teammate discovery while my team has open seats
            </label>
          )}
          <button className={buttonClass}>Create team</button>
        </fieldset>
        {state && !state.ok && <ActionFeedback state={state} />}
      </form>
    </Card>
  );
}
