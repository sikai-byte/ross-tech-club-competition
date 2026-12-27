import {
  buttonClass,
  cardClass,
  Flash,
  formatEastern,
  inputClass,
  PageTitle,
  secondaryButtonClass,
} from "@/components/organizer/ui";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { loadOrganizerSnapshot } from "@/lib/organizer/data";
import { requireOrganizer } from "@/lib/organizer/guard";
import { grantOrganizerAccess, revokeOrganizerAccess } from "../../actions";

export default async function AccessPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const { supabase, ctx } = await requireOrganizer();
  const flash = await searchParams;
  const snapshot = await loadOrganizerSnapshot(supabase, DEFAULT_EVENT_ID);
  const profiles = new Map(snapshot.profiles.map((p) => [p.id, p]));
  const organizers = snapshot.roles.filter((r) => r.role === "organizer" && r.revoked_at === null);

  return (
    <>
      <PageTitle title="Organizer access">
        Organizers must enroll an authenticator app before they can open this dashboard.
      </PageTitle>
      <Flash {...flash} />

      <section className={cardClass}>
        <h2 className="text-lg font-bold text-ross-navy">Grant access</h2>
        <form action={grantOrganizerAccess} className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <label className="text-xs font-semibold text-ross-navy">
            Email of an existing account
            <input type="email" name="email" required className={`mt-1 ${inputClass}`} />
          </label>
          <label className="text-xs font-semibold text-ross-navy">
            Reason
            <input name="reason" required maxLength={500} className={`mt-1 ${inputClass}`} />
          </label>
          <button type="submit" className={`${buttonClass} self-end`}>
            Grant
          </button>
        </form>
      </section>

      <section className={`${cardClass} mt-4`}>
        <h2 className="text-lg font-bold text-ross-navy">Organizers ({organizers.length})</h2>
        <ul className="mt-2 divide-y divide-surface-border">
          {organizers.map((role) => {
            const profile = profiles.get(role.user_id);
            return (
              <li key={role.user_id} className="py-3 text-sm">
                <p className="font-semibold">
                  {profile?.full_name || "(no name yet)"}
                  {role.user_id === ctx.userId && " (you)"}
                </p>
                <p className="break-all text-xs text-ink-muted">
                  {profile?.email} · Since {formatEastern(role.granted_at)} ET
                </p>
                {organizers.length > 1 && (
                  <form action={revokeOrganizerAccess} className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <input type="hidden" name="userId" value={role.user_id} />
                    <input
                      name="reason"
                      required
                      maxLength={500}
                      placeholder="Reason"
                      aria-label={`Reason for revoking ${profile?.email}`}
                      className={inputClass}
                    />
                    <button type="submit" className={`${secondaryButtonClass} whitespace-nowrap`}>
                      Revoke access
                    </button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
