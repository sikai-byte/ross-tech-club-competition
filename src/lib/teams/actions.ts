"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { getFeatureFlags, type FeatureFlags } from "@/lib/config/feature-flags";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sendTeamInviteEmail, type InviteEmailStatus } from "@/lib/teams/invite-email";

export interface ActionState {
  ok: boolean;
  message: string;
}

interface CreateTeamState extends ActionState {
  teamId?: string;
  warnings?: string[];
}

type TeamClient = NonNullable<Awaited<ReturnType<typeof createServerSupabaseClient>>>;

const id = z.string().uuid();
const text = z.string().trim().max(500).default("");
const umichEmail = z.string().max(254).email().endsWith("@umich.edu");
const checkbox = z
  .string()
  .optional()
  .transform((value) => value === "on");

function rpcErrorMessage(error: { code: string; message: string }) {
  // P0001 carries the rule message raised by the database function.
  return error.code === "P0001" ? error.message : "Something went wrong. Please try again.";
}

/**
 * Every team rule (role, captaincy, MFA, cutoff, capacity, composition) is enforced by the
 * database function being called, under the signed-in user's own session.
 */
async function callTeamRpc<T extends z.ZodRawShape>(
  formData: FormData,
  shape: T,
  fn: string,
  toArgs: (input: z.infer<z.ZodObject<T>>) => Record<string, unknown>,
  success: string,
  flag: keyof FeatureFlags = "registrationEnabled"
): Promise<ActionState> {
  if (!getFeatureFlags()[flag]) {
    return { ok: false, message: "This feature is not available yet." };
  }
  const parsed = z.object(shape).safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, message: "Check the form and try again." };
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { ok: false, message: "Authentication backend is not configured." };
  }

  const { data, error } = await supabase.rpc(fn, toArgs(parsed.data));
  if (error) {
    return { ok: false, message: rpcErrorMessage(error) };
  }
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: data === "waitlisted" ? "Registration is full — your team is on the waitlist." : success,
  };
}

export async function setDirectoryListing(_: ActionState | null, form: FormData) {
  return callTeamRpc(
    form,
    { optIn: z.enum(["true", "false"]), showBio: checkbox, showSkills: checkbox, availability: text },
    "set_directory_listing",
    (i) => ({
      p_event_id: DEFAULT_EVENT_ID,
      p_opt_in: i.optIn === "true",
      p_show_bio: i.showBio,
      p_show_skills: i.showSkills,
      p_availability: i.availability,
    }),
    "Your team-finder settings were saved.",
    "teamDiscoveryEnabled"
  );
}

function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

async function saveEmailInvite(supabase: TeamClient, teamId: string, email: string) {
  if (!umichEmail.safeParse(email).success) return "Enter a student's @umich.edu email address.";
  const { error } = await supabase.rpc("invite_to_team", { p_team_id: teamId, p_email: email });
  return error ? rpcErrorMessage(error) : null;
}

function deliveryNote(status: InviteEmailStatus) {
  switch (status) {
    case "sent": return "Invitation email sent.";
    case "unconfigured": return "Invitation saved in the portal. Email delivery is not configured.";
    case "sender-unverified": return "Invitation saved in the portal. Email delivery needs a verified sender domain.";
    case "failed": return "Invitation saved in the portal, but the email could not be sent.";
  }
}

export async function createTeam(_: CreateTeamState | null, form: FormData): Promise<CreateTeamState> {
  const flags = getFeatureFlags();
  if (!flags.registrationEnabled) {
    return { ok: false, message: "This feature is not available yet." };
  }
  const parsed = z.object({ name: z.string().trim().min(1).max(80), discoverable: checkbox })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "Enter a team name between 1 and 80 characters." };
  const { name, discoverable } = parsed.data;
  const emails = [...new Set(form.getAll("teammateEmail")
    .filter((value): value is string => typeof value === "string")
    .map(normalizeEmail)
    .filter(Boolean))];
  if (emails.length > 3) return { ok: false, message: "Enter up to three teammate emails." };

  const supabase = await createServerSupabaseClient();
  if (!supabase) return { ok: false, message: "Authentication backend is not configured." };
  const { data: teamId, error } = await supabase.rpc("create_team", {
    p_event_id: DEFAULT_EVENT_ID,
    p_name: name,
  });
  if (error) return { ok: false, message: rpcErrorMessage(error) };

  const warnings: string[] = [];
  const saved: string[] = [];
  for (const email of emails) {
    const failure = await saveEmailInvite(supabase, teamId, email);
    if (failure) warnings.push(`Could not invite ${email}: ${failure}`);
    else saved.push(email);
  }
  if (discoverable && flags.teamDiscoveryEnabled) {
    const { error: listingError } = await supabase.rpc("update_team_listing", {
      p_team_id: teamId,
      p_name: name,
      p_discoverable: true,
      p_roles_sought: "",
      p_description: "",
    });
    if (listingError) warnings.push(`Could not list your team: ${rpcErrorMessage(listingError)}`);
  }

  const deliveries = await Promise.all(saved.map((email) => sendTeamInviteEmail(email, name)));
  deliveries.forEach((status, index) => {
    if (status !== "sent") warnings.push(`${saved[index]}: ${deliveryNote(status)}`);
  });
  revalidatePath("/", "layout");
  const inviteCount = saved.length === 1 ? "1 invitation" : `${saved.length} invitations`;
  return {
    ok: true,
    teamId,
    message: `Team created. You are the captain.${saved.length ? ` ${inviteCount} saved in the portal.` : ""}`,
    warnings,
  };
}

export async function updateTeamListing(_: ActionState | null, form: FormData) {
  return callTeamRpc(
    form,
    { teamId: id, name: text, discoverable: checkbox, description: text },
    "update_team_listing",
    (i) => ({
      p_team_id: i.teamId,
      p_name: i.name,
      p_discoverable: i.discoverable,
      p_roles_sought: "",
      p_description: i.description,
    }),
    "Team listing saved."
  );
}

export async function inviteByEmail(_: ActionState | null, form: FormData) {
  if (!getFeatureFlags().registrationEnabled) {
    return { ok: false, message: "This feature is not available yet." };
  }
  const parsed = z.object({ teamId: id, email: z.string().transform(normalizeEmail) })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "Check the form and try again." };
  const { teamId, email } = parsed.data;
  const supabase = await createServerSupabaseClient();
  if (!supabase) return { ok: false, message: "Authentication backend is not configured." };

  const failure = await saveEmailInvite(supabase, teamId, email);
  if (failure) return { ok: false, message: failure };
  const { data: team, error } = await supabase.from("teams").select("name").eq("id", teamId).single();
  if (error || !team) console.warn("Team invitation email skipped: the team name could not be loaded.");
  const status = team && !error ? await sendTeamInviteEmail(email, team.name) : "failed";
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: `${deliveryNote(status)} The student can respond after signing in; the invitation expires in 7 days.`,
  };
}

export async function inviteFromDirectory(_: ActionState | null, form: FormData) {
  return callTeamRpc(
    form,
    { teamId: id, userId: id },
    "invite_to_team",
    (i) => ({ p_team_id: i.teamId, p_user_id: i.userId }),
    "Invitation sent."
  );
}

export async function requestToJoin(_: ActionState | null, form: FormData) {
  return callTeamRpc(
    form,
    { teamId: id },
    "request_to_join",
    (i) => ({ p_team_id: i.teamId }),
    "Join request sent to the captain."
  );
}

export async function respondToInvitation(_: ActionState | null, form: FormData) {
  return callTeamRpc(
    form,
    { invitationId: id, response: z.enum(["accept", "decline"]) },
    "respond_to_invitation",
    (i) => ({ p_invitation_id: i.invitationId, p_accept: i.response === "accept" }),
    "Response recorded."
  );
}

export async function cancelInvitation(_: ActionState | null, form: FormData) {
  return callTeamRpc(
    form,
    { invitationId: id },
    "cancel_invitation",
    (i) => ({ p_invitation_id: i.invitationId }),
    "Cancelled."
  );
}

export async function leaveTeam(_: ActionState | null, form: FormData) {
  return callTeamRpc(
    form,
    { teamId: id },
    "leave_team",
    (i) => ({ p_team_id: i.teamId }),
    "You left the team."
  );
}

export async function removeMember(_: ActionState | null, form: FormData) {
  return callTeamRpc(
    form,
    { teamId: id, userId: id },
    "remove_member",
    (i) => ({ p_team_id: i.teamId, p_user_id: i.userId }),
    "Member removed."
  );
}

export async function transferCaptaincy(_: ActionState | null, form: FormData) {
  return callTeamRpc(
    form,
    { teamId: id, userId: id },
    "transfer_captaincy",
    (i) => ({ p_team_id: i.teamId, p_user_id: i.userId }),
    "Captaincy transferred."
  );
}

export async function requestRegistration(_: ActionState | null, form: FormData) {
  return callTeamRpc(
    form,
    { teamId: id },
    "request_registration",
    (i) => ({ p_team_id: i.teamId }),
    "Registration requested. The organizers will review your team."
  );
}

export async function cancelRegistrationRequest(_: ActionState | null, form: FormData) {
  return callTeamRpc(
    form,
    { teamId: id },
    "cancel_registration_request",
    (i) => ({ p_team_id: i.teamId }),
    "Request cancelled. Your team is forming again."
  );
}

export async function withdrawTeam(_: ActionState | null, form: FormData) {
  return callTeamRpc(
    form,
    { teamId: id },
    "withdraw_team",
    (i) => ({ p_team_id: i.teamId }),
    "Team withdrawn."
  );
}

const ORGANIZER_ACTIONS = {
  approve: "organizer_approve_team",
  override: "organizer_override_registration",
  return: "organizer_return_team",
  lock: "organizer_lock_team",
  withdraw: "organizer_withdraw_team",
  captain: "organizer_set_captain",
} as const;

export async function organizerTeamAction(_: ActionState | null, form: FormData) {
  const decision = z
    .enum(["approve", "override", "return", "lock", "withdraw", "captain"])
    .safeParse(form.get("decision"));
  if (!decision.success) {
    return { ok: false, message: "Choose an action." };
  }
  const result = await callTeamRpc(
    form,
    { teamId: id, reason: text, userId: z.string().optional() },
    ORGANIZER_ACTIONS[decision.data],
    (i) => ({
      p_team_id: i.teamId,
      ...(decision.data === "approve" ? {} : { p_reason: i.reason }),
      ...(decision.data === "captain" ? { p_user_id: i.userId } : {}),
    }),
    "Saved and logged."
  );
  if (decision.data === "captain" && result.message === "Captaincy can only go to a current team member.") {
    return { ok: false, message: "Choose a current team member as team lead." };
  }
  return result;
}
