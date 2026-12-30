import { z } from "zod";
import { provisionTeamBranches, releaseTeamBranches, saveGithubRepoConfig } from "@/lib/github/server";
import {
  MAX_FORM_BYTES, MAX_MATERIAL_BYTES, onboardingFields, parseEasternRelease, safeFilename, uploadFields,
} from "@/lib/kickoff/model";
import { kickoffEnabled, mutateKickoff } from "@/lib/kickoff/server";
import { checkOrganizer } from "@/lib/organizer/guard";

const uuid = z.string().uuid();
const reasonField = z.string().trim().min(1).max(500);

function result(query: string) {
  return new Response(null, { status: 303, headers: { Location: "/organizer/kickoff?" + query } });
}

export async function POST(request: Request) {
  if (!kickoffEnabled()) return new Response(null, { status: 404 });
  const origin = request.headers.get("origin");
  const host = request.headers.get("host") ?? new URL(request.url).host;
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== host) return new Response(null, { status: 403 });
  const organizer = await checkOrganizer();
  if (!organizer.ok) return new Response(null, { status: organizer.code === "unauthenticated" ? 401 : 403 });
  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length <= 0 || length > MAX_FORM_BYTES) return result("error=size");
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return result("error=input");
  }
  const action = form.get("operation");
  const fields = Object.fromEntries(form);
  if (action === "github_configure" || action === "github_provision" || action === "github_release") {
    const outcome = await (action === "github_configure" ? saveGithubRepoConfig(organizer.ctx, fields)
      : action === "github_provision" ? provisionTeamBranches(organizer.ctx) : releaseTeamBranches(organizer.ctx))
      .catch(() => ({ ok: false, error: "github_save" } as const));
    return outcome.ok ? result("saved=" + action) : result("error=" + outcome.error);
  }
  let input: Record<string, unknown>;
  if (action === "upload") {
    const parsed = uploadFields.safeParse(fields);
    const file = form.get("file");
    if (!parsed.success || !(file instanceof File)) return result("error=upload");
    if (!file.size || file.size > MAX_MATERIAL_BYTES) return result("error=size");
    input = { ...parsed.data, filename: safeFilename(file.name), content: Buffer.from(await file.arrayBuffer()).toString("base64") };
  } else if (action === "onboarding") {
    const parsed = onboardingFields.safeParse(fields);
    if (!parsed.success) return result("error=onboarding");
    input = parsed.data;
  } else if (action === "devin_publish" || action === "devin_schedule" || action === "devin_withdraw") {
    input = {};
    if (action === "devin_schedule") {
      const release_at = typeof fields.release_at === "string" ? parseEasternRelease(fields.release_at) : null;
      if (!release_at || Date.parse(release_at) <= Date.now()) return result("error=schedule");
      input.release_at = release_at;
    }
  } else if (action === "devin_status") {
    const parsed = z.object({ id: uuid, status: z.enum(["not_requested", "invited", "active", "issue"]) }).safeParse(fields);
    if (!parsed.success) return result("error=input");
    input = parsed.data;
  } else if (action === "lock") {
    const reason = reasonField.safeParse(fields.reason);
    if (!reason.success || form.get("confirm") !== "on") return result("error=lock");
    input = { reason: reason.data };
  } else if (action === "publish" || action === "schedule" || action === "archive" || action === "finalist") {
    const id = uuid.safeParse(fields.id);
    if (!id.success) return result("error=input");
    input = { id: id.data };
    if (action === "schedule") {
      const release_at = typeof fields.release_at === "string" ? parseEasternRelease(fields.release_at) : null;
      if (!release_at || Date.parse(release_at) <= Date.now()) return result("error=schedule");
      input.release_at = release_at;
    }
    if (action === "finalist") {
      const reason = reasonField.safeParse(fields.reason);
      if (!reason.success || (fields.enabled !== "true" && fields.enabled !== "false")) return result("error=input");
      Object.assign(input, { reason: reason.data, enabled: fields.enabled === "true" });
    }
  } else {
    return result("error=input");
  }
  return (await mutateKickoff(organizer.ctx, action, input)) ? result("saved=" + action) : result("error=save");
}
