import type { AuthenticatedContext } from "@/lib/auth/session";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/admin";
import type { KickoffData } from "./model";

export function kickoffEnabled() {
  return getFeatureFlags().participantResourcesEnabled;
}

function kickoffClient() {
  return kickoffEnabled() ? createServiceRoleSupabaseClient() : null;
}

function identity(ctx: AuthenticatedContext | null) {
  return {
    p_event: DEFAULT_EVENT_ID,
    p_user: ctx && !ctx.synthetic ? ctx.userId : null,
    p_aal: ctx && !ctx.synthetic ? ctx.mfaLevel : null,
  };
}

export async function loadKickoff(ctx: AuthenticatedContext | null, manage = false) {
  const client = kickoffClient();
  if (!client) return null;
  const result = await client.rpc("kickoff_read", { ...identity(ctx), p_manage: manage });
  if (result.error) throw new Error("Unable to load kickoff resources.");
  return result.data as KickoffData | null;
}

export async function downloadKickoff(ctx: AuthenticatedContext | null, id: string) {
  const client = kickoffClient();
  if (!client) return null;
  const { p_event, p_user } = identity(ctx);
  const result = await client.rpc("kickoff_download", { p_event, p_user, p_material: id });
  if (result.error) throw new Error("Unable to download the resource.");
  return result.data as { filename: string; content: string } | null;
}

export async function mutateKickoff(ctx: AuthenticatedContext, action: string, input: Record<string, unknown>) {
  const client = kickoffClient();
  if (!client || ctx.synthetic || ctx.mfaLevel !== "aal2" || !ctx.roles.includes("organizer")) return false;
  const { error } = await client.rpc("kickoff_mutate", { ...identity(ctx), p_action: action, p_input: input });
  return !error;
}
