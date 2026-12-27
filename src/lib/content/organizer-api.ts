import { NextResponse } from "next/server";
import { z, type ZodType } from "zod";
import { requireEventRole } from "@/lib/auth/session";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { getOrganizerEventContent, toDatabaseFields } from "@/lib/content/public-content";
import { announcementSchema, eventCopySchema, faqSchema, milestoneSchema, sponsorSchema } from "@/lib/content/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const resourceSchemas = {
  milestones: milestoneSchema,
  sponsors: sponsorSchema,
  faq_items: faqSchema,
  announcements: announcementSchema,
};

const eventRequestSchema = z.object({
  action: z.enum(["draft", "publish"]),
  copy: eventCopySchema,
}).strict();

export async function withOrganizer(run: () => Promise<Response>) {
  try {
    const { decision } = await requireEventRole("organizer");
    if (!decision.allowed) {
      return NextResponse.json(
        { error: decision.message, code: decision.code },
        { status: decision.code === "unauthenticated" ? 401 : 403 }
      );
    }
    return await run();
  } catch (error) {
    console.error("Organizer content request failed", error);
    return NextResponse.json({ error: "Content could not be loaded or saved. Try again." }, { status: 500 });
  }
}

async function parseBody<T>(request: Request, schema: ZodType<T, z.ZodTypeDef, unknown>) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    return {
      response: NextResponse.json({
        error: "Check the submitted fields.",
        fieldErrors: Object.fromEntries(result.error.issues.map((issue) => [
          issue.path.join(".") || "_form", issue.message,
        ])),
      }, { status: 400 }),
    };
  }
  return { data: result.data };
}

function notFound() {
  return NextResponse.json({ error: "Content was not found for this event." }, { status: 404 });
}

export function listContent() {
  return withOrganizer(async () => {
    const content = await getOrganizerEventContent();
    return content ? NextResponse.json(content) : notFound();
  });
}

export function updateEventCopy(request: Request) {
  return withOrganizer(async () => {
    const body = await parseBody(request, eventRequestSchema);
    if (body.response) return body.response;

    const client = await createServerSupabaseClient();
    if (!client) throw new Error("Content storage is not configured.");

    const { action, copy } = body.data;
    const fields = toDatabaseFields(copy);
    const result = action === "draft"
      ? await client.from("event_content_drafts").upsert({ event_id: DEFAULT_EVENT_ID, copy: fields })
      : await client.rpc("publish_event_copy", { p_event_id: DEFAULT_EVENT_ID, p_copy: fields });

    if (result.error?.code === "P0002" || result.error?.code === "23503") return notFound();
    if (result.error?.code === "PT409") {
      return NextResponse.json({ error: result.error.message }, { status: 409 });
    }
    if (result.error?.code === "23514" && result.error.message.includes("events_registration_window_valid")) {
      return NextResponse.json({
        error: "Check the submitted fields.",
        fieldErrors: { "copy.registrationCloseAt": "Registration must close after it opens." },
      }, { status: 400 });
    }
    if (result.error) throw result.error;
    return NextResponse.json({ saved: true });
  });
}

export type ItemRouteContext = { params: Promise<{ id: string }> };

export function mutateItem(
  resource: keyof typeof resourceSchemas,
  method: "POST" | "PATCH" | "DELETE",
  request: Request,
  context?: ItemRouteContext
) {
  return withOrganizer(async () => {
    const id = context && (await context.params).id;
    if (method !== "POST" && !z.string().uuid().safeParse(id).success) return notFound();

    let fields: Record<string, unknown> = {};
    if (method !== "DELETE") {
      const schema = resourceSchemas[resource];
      const partial: ZodType<Record<string, unknown>, z.ZodTypeDef, unknown> = schema.partial();
      const body = await parseBody<Record<string, unknown>>(request, method === "POST"
        ? schema
        : partial.refine((value) => Object.keys(value).length > 0, "Enter at least one change."));
      if (body.response) return body.response;
      fields = toDatabaseFields(body.data);
    }

    const client = await createServerSupabaseClient();
    if (!client) throw new Error("Content storage is not configured.");

    const table = client.from(resource);
    const mutation = method === "POST"
      ? table.insert({ ...fields, event_id: DEFAULT_EVENT_ID })
      : (method === "PATCH" ? table.update(fields) : table.delete())
        .eq("event_id", DEFAULT_EVENT_ID).eq("id", id!);
    const result = await mutation.select("id").maybeSingle();

    if (result.error?.code === "23503") return notFound();
    if (result.error) throw result.error;
    if (!result.data) return notFound();
    return NextResponse.json({ id: result.data.id }, { status: method === "POST" ? 201 : 200 });
  });
}
