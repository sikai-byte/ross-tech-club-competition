"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { requireOrganizer } from "@/lib/organizer/guard";

const reason = z.string().trim().max(500);
const requiredReason = reason.min(1);

const teamSchema = z.object({
  teamId: z.string().uuid(),
  action: z.enum(["register", "return_to_forming", "withdraw", "lock", "unlock"]),
  reason,
  override: z.literal("on").optional(),
});
const invitationSchema = z.object({
  teamId: z.string().uuid(),
  invitationId: z.string().uuid(),
  reason: requiredReason,
});
const grantSchema = z.object({ email: z.string().trim().email().max(254), reason: requiredReason });
const revokeSchema = z.object({ userId: z.string().uuid(), reason: requiredReason });

function parse<T extends z.ZodTypeAny>(schema: T, formData: FormData, path: string): z.infer<T> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const missingReason = parsed.error.issues.some((issue) => issue.path[0] === "reason");
    redirect(`${path}?error=${missingReason ? "reason_required" : "invalid_input"}`);
  }
  return parsed.data;
}

async function run(fn: string, args: Record<string, unknown>, path: string, notice: string) {
  const { supabase } = await requireOrganizer();
  const { error } = await supabase.rpc(fn, args);
  if (error) redirect(`${path}?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/organizer", "layout");
  redirect(`${path}?notice=${notice}`);
}

export async function setTeamStatus(formData: FormData) {
  await requireOrganizer();
  const data = parse(teamSchema, formData, "/organizer/teams");
  await run(
    "organizer_set_team_status",
    {
      p_team_id: data.teamId,
      p_action: data.action,
      p_reason: data.reason,
      p_override: data.override === "on",
    },
    `/organizer/teams/${data.teamId}`,
    "team_updated"
  );
}

export async function revokeInvitation(formData: FormData) {
  await requireOrganizer();
  const data = parse(invitationSchema, formData, "/organizer/teams");
  await run(
    "organizer_revoke_invitation",
    { p_invitation_id: data.invitationId, p_reason: data.reason },
    `/organizer/teams/${data.teamId}`,
    "invitation_revoked"
  );
}

export async function grantOrganizerAccess(formData: FormData) {
  await requireOrganizer();
  const data = parse(grantSchema, formData, "/organizer/access");
  await run(
    "organizer_grant_access",
    { p_event_id: DEFAULT_EVENT_ID, p_email: data.email, p_reason: data.reason },
    "/organizer/access",
    "access_granted"
  );
}

export async function revokeOrganizerAccess(formData: FormData) {
  await requireOrganizer();
  const data = parse(revokeSchema, formData, "/organizer/access");
  await run(
    "organizer_revoke_access",
    { p_event_id: DEFAULT_EVENT_ID, p_user_id: data.userId, p_reason: data.reason },
    "/organizer/access",
    "access_revoked"
  );
}
