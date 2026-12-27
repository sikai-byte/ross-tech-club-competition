// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { evaluateRoleAccess } from "@/lib/auth/policy";
import type { AuthenticatedContext } from "@/lib/auth/session";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { GET } from "@/app/api/organizer/content/route";
import { PATCH as patchEvent } from "@/app/api/organizer/content/event/route";
import { POST as postFaq } from "@/app/api/organizer/content/faqs/route";
import { POST as postMilestone } from "@/app/api/organizer/content/milestones/route";
import { POST as postSponsor } from "@/app/api/organizer/content/sponsors/route";
import { POST as postAnnouncement } from "@/app/api/organizer/content/announcements/route";
import { PATCH as patchFaq, DELETE as deleteFaq } from "@/app/api/organizer/content/faqs/[id]/route";
import { PATCH as patchMilestone, DELETE as deleteMilestone } from "@/app/api/organizer/content/milestones/[id]/route";
import { PATCH as patchSponsor, DELETE as deleteSponsor } from "@/app/api/organizer/content/sponsors/[id]/route";
import { PATCH as patchAnnouncement, DELETE as deleteAnnouncement } from "@/app/api/organizer/content/announcements/[id]/route";

const { requireRole, createClient } = vi.hoisted(() => ({ requireRole: vi.fn(), createClient: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ requireEventRole: requireRole }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: createClient }));

const organizer: AuthenticatedContext = {
  userId: "organizer", email: "organizer@example.com", roles: ["organizer"], mfaLevel: "aal2",
};
const id = "37dfb4ac-19d8-458e-956e-ee4c8f35129b";
const itemCtx = { params: Promise.resolve({ id }) };

function authorize(ctx: AuthenticatedContext | null) {
  requireRole.mockImplementation(async (requiredRole) => ({
    ctx,
    decision: evaluateRoleAccess({
      isAuthenticated: ctx !== null, activeRoles: ctx?.roles ?? [],
      requiredRole, mfaLevel: ctx?.mfaLevel ?? "aal1",
    }),
  }));
}

function request(method = "POST", body: unknown = {}) {
  return new Request("http://localhost/api/organizer/content", {
    method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("organizer content routes", () => {
  it.each([
    { ctx: null, status: 401, code: "unauthenticated" },
    { ctx: { ...organizer, roles: ["participant"] } as AuthenticatedContext, status: 403, code: "insufficient_role" },
    { ctx: { ...organizer, mfaLevel: "aal1" } as AuthenticatedContext, status: 403, code: "mfa_required" },
  ])("rejects $code across reads and mutations before opening the database", async ({ ctx, status, code }) => {
    authorize(ctx);
    const responses = await Promise.all([
      GET(), patchEvent(request("PATCH")),
      ...[postFaq, postMilestone, postSponsor, postAnnouncement].map((post) => post(request())),
      ...[patchFaq, patchMilestone, patchSponsor, patchAnnouncement].map((patch) => patch(request("PATCH"), itemCtx)),
      ...[deleteFaq, deleteMilestone, deleteSponsor, deleteAnnouncement].map((remove) => remove(request("DELETE"), itemCtx)),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(status);
      expect(await response.json()).toMatchObject({ code });
    }
    expect(requireRole).toHaveBeenCalledTimes(14);
    expect(requireRole).toHaveBeenCalledWith("organizer");
    expect(createClient).not.toHaveBeenCalled();
  });

  it("returns useful validation errors for invalid and empty requests", async () => {
    authorize(organizer);
    const response = await postFaq(request("POST", { question: "", answer: "" }));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ fieldErrors: { question: expect.any(String), answer: expect.any(String) } });
    expect((await patchFaq(request("PATCH"), itemCtx)).status).toBe(400);
    expect((await patchEvent(request("PATCH", { action: "publish" }))).status).toBe(400);
    expect((await deleteFaq(request("DELETE"), { params: Promise.resolve({ id: "invalid" }) })).status).toBe(404);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("scopes insert, publish and delete to the event and returns 404 for a missing row", async () => {
    authorize(organizer);
    const query = {
      insert: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(), delete: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { id }, error: null }),
    };
    const from = vi.fn().mockReturnValue(query);
    createClient.mockResolvedValue({ from });

    expect((await postFaq(request("POST", { question: "Question", answer: "Answer" }))).status).toBe(201);
    expect(from).toHaveBeenCalledWith("faq_items");
    expect(query.insert).toHaveBeenCalledWith({ event_id: DEFAULT_EVENT_ID, question: "Question", answer: "Answer" });
    expect((await patchFaq(request("PATCH", { publicationStatus: "approved" }), itemCtx)).status).toBe(200);
    expect(query.update).toHaveBeenCalledWith({ publication_status: "approved" });
    expect(query.eq.mock.calls).toEqual([["event_id", DEFAULT_EVENT_ID], ["id", id]]);
    query.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    expect((await deleteFaq(request("DELETE"), itemCtx)).status).toBe(404);
    expect(query.delete).toHaveBeenCalledOnce();
    expect(query.eq.mock.calls.slice(-2)).toEqual([["event_id", DEFAULT_EVENT_ID], ["id", id]]);
  });

  it("stores event drafts privately and publishes via the atomic publish function", async () => {
    authorize(organizer);
    const upsert = vi.fn().mockResolvedValue({ error: null });
    const from = vi.fn().mockReturnValue({ upsert });
    const rpc = vi.fn().mockResolvedValue({ error: null });
    createClient.mockResolvedValue({ from, rpc });
    const copy = {
      name: "Event", termLabel: "Winter 2027", tagline: "Headline", heroSummary: "Public summary",
      prizeCopy: "Prizes", maizepagesUrl: "", contactEmails: ["organizer@example.com"],
      registrationEnabled: true, registrationOpenAt: "2027-01-15T13:00:00-05:00",
      registrationCloseAt: "2027-01-19T23:00:00-05:00", maxRegisteredParticipants: 150, waitlistEnabled: false,
    };
    expect((await patchEvent(request("PATCH", { action: "draft", copy }))).status).toBe(200);
    expect(from).toHaveBeenCalledWith("event_content_drafts");
    expect(upsert).toHaveBeenCalledWith({
      event_id: DEFAULT_EVENT_ID, copy: expect.objectContaining({
        prize_copy: "Prizes", maizepages_url: null, registration_enabled: true,
        registration_open_at: copy.registrationOpenAt, registration_close_at: copy.registrationCloseAt,
        max_registered_participants: 150, waitlist_enabled: false,
      }),
    });
    expect(rpc).not.toHaveBeenCalled();

    expect((await patchEvent(request("PATCH", { action: "publish", copy }))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("publish_event_copy", {
      p_event_id: DEFAULT_EVENT_ID, p_copy: expect.objectContaining({
        prize_copy: "Prizes", registration_enabled: true, registration_open_at: copy.registrationOpenAt,
        registration_close_at: copy.registrationCloseAt, max_registered_participants: 150, waitlist_enabled: false,
      }),
    });

    rpc.mockResolvedValueOnce({ error: { code: "23514", message: "violates check constraint events_registration_window_valid" } });
    const invalidWindow = await patchEvent(request("PATCH", {
      action: "publish", copy: { ...copy, registrationOpenAt: undefined },
    }));
    expect(invalidWindow.status).toBe(400);
    expect(await invalidWindow.json()).toMatchObject({
      fieldErrors: { "copy.registrationCloseAt": "Registration must close after it opens." },
    });

    const message = "Registration is locked at kickoff. Reload the editor to publish copy changes.";
    rpc.mockResolvedValueOnce({ error: { code: "PT409", message } });
    const locked = await patchEvent(request("PATCH", { action: "publish", copy }));
    expect(locked.status).toBe(409);
    expect(await locked.json()).toEqual({ error: message });
  });
});
