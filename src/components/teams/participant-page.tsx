import { notFound, redirect } from "next/navigation";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ParticipantNav } from "@/components/teams/ui";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { APPROVED_EVENT_DEFAULTS, DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { getFeatureFlags, type FeatureFlags } from "@/lib/config/feature-flags";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { TeamWorkspace } from "@/lib/teams/types";

/** Gates a participant page and loads the caller's redacted team workspace. */
export async function loadParticipantWorkspace(flag: keyof FeatureFlags) {
  if (!getFeatureFlags()[flag]) notFound();
  const ctx = await getAuthenticatedContext();
  const supabase = await createServerSupabaseClient();
  if (!ctx || !supabase) redirect("/auth/sign-in");

  const { data } = await supabase.rpc("get_team_workspace", { p_event_id: DEFAULT_EVENT_ID });
  return { supabase, workspace: data as TeamWorkspace | null };
}

export function ParticipantPage({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const features = getFeatureFlags();

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader features={features} />
      <main id="main-content" className="flex-1 bg-surface-muted px-4 py-8 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-5">
          <ParticipantNav
            myTeam={features.registrationEnabled}
            directory={features.teamDiscoveryEnabled}
          />
          <h1 className="text-2xl font-bold text-ross-navy">{title}</h1>
          {children}
        </div>
      </main>
      <SiteFooter contactEmails={APPROVED_EVENT_DEFAULTS.contactEmails} />
    </div>
  );
}

export function UnavailableNotice() {
  return (
    <p role="alert" className="text-sm text-ink-muted">
      Team features are available to verified competition participants. If you believe this is an
      error, contact the organizing committee.
    </p>
  );
}
