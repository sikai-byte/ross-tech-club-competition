// @vitest-environment node
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/round1/[role]/route";
import { inspectPaper } from "@/lib/round1/pdf";

const mocks = vi.hoisted(() => ({
  role: vi.fn(), client: vi.fn(), rpc: vi.fn(), sign: vi.fn(), upload: vi.fn(), remove: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ requireEventRole: mocks.role }));
vi.mock("@/lib/supabase/admin", () => ({ createServiceRoleSupabaseClient: mocks.client }));

const id = "20270000-0000-4000-8000-000000000021";
const actor = "20270000-0000-4000-8000-000000000031";
const origin = "https://competition.example";
const params = (role: string) => ({ params: Promise.resolve({ role }) });
const get = (role: string) => GET(new Request(`${origin}/api/round1/${role}?id=${id}`), params(role));
const post = (role: string, form: FormData, requestOrigin = origin) => POST(
  new Request(`${origin}/api/round1/${role}`, {
    method: "POST", headers: { origin: requestOrigin, "content-length": "1024" }, body: form,
  }),
  params(role)
);
async function pdf(count: number) {
  const document = await PDFDocument.create();
  for (let i = 0; i < count; i++) document.addPage();
  return new File([new Uint8Array(await document.save({ addDefaultPage: false }))], "Identifying name.pdf", { type: "application/pdf" });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_FEATURE_ROUND1_SUBMISSIONS", "true");
  mocks.role.mockResolvedValue({ ctx: { userId: actor, mfaLevel: "aal1" }, decision: { allowed: true } });
  mocks.client.mockReturnValue({ rpc: mocks.rpc, storage: { from: () => ({
    createSignedUrl: mocks.sign, upload: mocks.upload, remove: mocks.remove,
  }) } });
});
afterEach(() => vi.unstubAllEnvs());

it("disables requests before touching auth, storage or the service client", async () => {
  vi.stubEnv("NEXT_PUBLIC_FEATURE_ROUND1_SUBMISSIONS", "false");
  expect((await get("judge")).status).toBe(404);
  expect((await post("organizer", new FormData())).status).toBe(404);
  expect(mocks.role).not.toHaveBeenCalled();
  expect(mocks.client).not.toHaveBeenCalled();
});

it("checks role and database download scope before signing only a matched object for 60 seconds", async () => {
  mocks.role.mockResolvedValueOnce({ ctx: { userId: actor }, decision: { allowed: false, code: "mfa_required" } });
  expect((await get("organizer")).status).toBe(403);
  expect(mocks.client).not.toHaveBeenCalled();
  mocks.rpc.mockResolvedValueOnce({ data: null });
  expect((await get("judge")).status).toBe(404);
  expect(mocks.sign).not.toHaveBeenCalled();
  expect(mocks.rpc).toHaveBeenCalledWith("round1_download", expect.objectContaining({
    p_user: actor, p_view: "judge", p_id: id,
  }));
  mocks.rpc.mockResolvedValue({ data: "opaque-object-key" });
  mocks.sign.mockResolvedValue({ data: { signedUrl: "https://storage.example/signed" } });
  const response = await get("judge");
  expect(response.status).toBe(303);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(mocks.sign).toHaveBeenCalledWith("opaque-object-key", 60, { download: "round1-white-paper.pdf" });
});

it("rejects missing or oversized lengths and ineligible participants before reading the body", async () => {
  const form = new FormData();
  form.set("action", "submit_paper");
  const request = (length?: string) => {
    const headers = new Headers({ origin });
    if (length !== undefined) headers.set("content-length", length);
    return new Request(`${origin}/api/round1/participant`, { method: "POST", headers, body: form });
  };

  const missing = request();
  const oversized = request(String(4 * 1024 * 1024));
  expect((await POST(missing, params("participant"))).status).toBe(411);
  expect((await POST(oversized, params("participant"))).status).toBe(413);
  expect(missing.bodyUsed || oversized.bodyUsed).toBe(false);
  expect(mocks.rpc).not.toHaveBeenCalled();

  mocks.rpc.mockResolvedValue({ data: { canSubmit: false } });
  const nonCaptain = request("1024");
  expect((await POST(nonCaptain, params("participant"))).status).toBe(403);
  expect(nonCaptain.bodyUsed).toBe(false);
  expect(mocks.rpc).toHaveBeenCalledWith("round1_read", expect.objectContaining({ p_user: actor, p_view: "participant" }));
  expect(mocks.upload).not.toHaveBeenCalled();
});

it("validates actual PDF content, type, size and page count; ignores spoofed role and team fields", async () => {
  expect(await inspectPaper(new File(["%PDF-broken"], "fake.pdf", { type: "application/pdf" }))).toBeNull();
  expect(await inspectPaper(new File([await pdf(1)], "wrong.txt", { type: "text/plain" }))).toBeNull();
  expect(await inspectPaper(new File(["%PDF-", new Uint8Array(3 * 1024 * 1024)], "large.pdf", { type: "application/pdf" }))).toBeNull();
  expect(await inspectPaper(await pdf(0))).toBeNull();
  expect(await inspectPaper(await pdf(6))).toBeNull();
  expect((await inspectPaper(await pdf(5)))?.pages).toBe(5);
  const form = new FormData();
  form.set("action", "submit_paper");
  form.set("file", await pdf(1));
  form.set("team", id);
  form.set("reason", "spoofed");
  expect((await post("participant", form, "https://untrusted.example")).status).toBe(403);
  expect((await post("judge", form)).status).toBe(400);
  expect(mocks.upload).not.toHaveBeenCalled();
  mocks.upload.mockResolvedValue({});
  mocks.rpc.mockResolvedValueOnce({ data: { canSubmit: true } })
    .mockResolvedValueOnce({ data: { canSubmit: true } })
    .mockResolvedValueOnce({ error: { code: "P0001", message: "The submission deadline has passed." } });
  const unchecked = await post("participant", form);
  expect(unchecked.status).toBe(400);
  expect(await unchecked.json()).toEqual({ error: "Confirm you checked this PDF for identifying information." });
  expect(mocks.upload).not.toHaveBeenCalled();
  form.set("anonymity_confirmed", "yes");
  expect((await post("participant", form)).status).toBe(409);
  expect(mocks.rpc).toHaveBeenCalledWith("round1_mutate", expect.objectContaining({
    p_user: actor, p_action: "submit_paper", p_input: { id: expect.any(String), pages: 1, anonymity_confirmed: true },
  }));
  const key = mocks.upload.mock.calls[0]![0];
  expect(key).toMatch(/^[a-f0-9-]{36}$/);
  expect(mocks.remove).toHaveBeenCalledWith([key]);
});
