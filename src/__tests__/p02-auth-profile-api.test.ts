// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getProfile, PUT as putProfile } from "@/app/api/profile/route";
import { DELETE as deleteCv, GET as getCv, POST as uploadCv } from "@/app/api/profile/cv/route";
import { GET as getProfileById } from "@/app/api/profiles/[id]/route";
import { GET as getAgreements } from "@/app/api/agreements/route";
import { POST as acceptAgreement } from "@/app/api/agreements/accept/route";
import { POST as requestOtp } from "@/app/api/auth/request-otp/route";
import { POST as verifyOtp } from "@/app/api/auth/verify-otp/route";
import { POST as signOut } from "@/app/api/auth/sign-out/route";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
import { CV_BUCKET, CV_MAX_BYTES } from "@/lib/config/cv";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/admin";

vi.mock("@/lib/auth/session", () => ({ getAuthenticatedContext: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createServiceRoleSupabaseClient: vi.fn() }));
vi.mock("@/lib/config/feature-flags", () => ({ getFeatureFlags: () => ({ registrationEnabled: true }) }));

const user = { userId: "student-a", email: "alice.synthetic@umich.edu", roles: ["participant"] as const, mfaLevel: "aal1" as const };
const agreementId = "11111111-1111-4111-8111-111111111101";
const approvedAgreement = { id: agreementId, version: "1.2", is_binding: true };
const acceptedAt = "2027-01-21T18:30:00.000Z";
const otherStudent = "22222222-2222-4222-8222-222222222222";
const profileRow = {
  id: user.userId,
  email: user.email,
  full_name: "Alice Synthetic",
  program_category: "mba",
  program_detail: null,
  graduation_year: 2027,
  prior_industry: "Retail",
  target_industry: "Technology",
  cv_filename: null,
  cv_uploaded_at: null,
  experience: "Prototyping",
  bio: null,
  skills: [],
  interests: [],
  discoverable_opt_in: false,
  onboarding_completed_at: acceptedAt,
};
const profileEditFields = {
  fullName: profileRow.full_name,
  skills: [],
  interests: [],
  discoverableOptIn: false,
  experience: profileRow.experience,
  graduationYear: profileRow.graduation_year,
  priorIndustry: profileRow.prior_industry,
  targetIndustry: profileRow.target_industry,
};
const profileInput = { ...profileEditFields, programCategory: "mba" };

function request(path: string, method: "PUT" | "POST", body: unknown) {
  return new Request(`http://localhost${path}`, {
    method,
    headers: { "Content-Type": "application/json", "x-role": "organizer", "x-user-id": "student-b" },
    body: JSON.stringify(body),
  });
}

function selectResult(data: unknown, error: unknown = null) {
  const result = { data, error };
  return {
    eq: vi.fn().mockReturnThis(),
    gt: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue(result),
    single: vi.fn().mockResolvedValue(result),
    order: vi.fn().mockReturnThis(),
    then: (resolve: (value: typeof result) => void) => Promise.resolve(result).then(resolve),
  };
}

function database(client: unknown, admin = false) {
  if (admin) {
    vi.mocked(createServiceRoleSupabaseClient)
      .mockReturnValue(client as ReturnType<typeof createServiceRoleSupabaseClient>);
  } else {
    vi.mocked(createServerSupabaseClient)
      .mockResolvedValue(client as Awaited<ReturnType<typeof createServerSupabaseClient>>);
  }
}

function profileById(id: string) {
  return getProfileById(new Request(`http://localhost/api/profiles/${id}`), { params: Promise.resolve({ id }) });
}

function signedIn(roles: ("participant" | "judge" | "organizer")[] = ["participant"]) {
  vi.mocked(getAuthenticatedContext).mockResolvedValue({ ...user, roles });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getAuthenticatedContext).mockResolvedValue(null);
});

describe("P0.2 protected HTTP handlers", () => {
  it("requires an authenticated session on all private routes, even with forged role headers", async () => {
    const responses = await Promise.all([
      getProfile(),
      putProfile(request("/api/profile", "PUT", profileInput)),
      profileById(user.userId),
      acceptAgreement(request("/api/agreements/accept", "POST", { agreementId })),
      signOut(),
    ]);
    expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401, 401]);
    expect(createServerSupabaseClient).not.toHaveBeenCalled();
  });

  it("forbids looking up another account's private profile before querying the database", async () => {
    signedIn();
    expect((await profileById("student-b")).status).toBe(403);
    expect(createServerSupabaseClient).not.toHaveBeenCalled();
  });

  it("loads only the session user's profile for either handler", async () => {
    signedIn();
    const profile = selectResult(profileRow);
    database({ from: vi.fn().mockReturnValue(profile) });
    for (const response of [await getProfile(), await profileById(user.userId)]) {
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        profile: {
          id: user.userId, email: user.email, experience: profileRow.experience,
          graduationYear: 2027, priorIndustry: "Retail", targetIndustry: "Technology",
        },
      });
    }
    expect(profile.eq.mock.calls).toEqual([["id", user.userId], ["id", user.userId]]);
  });

  it("distinguishes a missing profile from a storage error", async () => {
    signedIn();
    database({ from: () => selectResult(null) });
    expect((await getProfile()).status).toBe(404);
    database({ from: () => selectResult(null, new Error("unavailable")) });
    expect((await profileById(user.userId)).status).toBe(503);
  });

  it("rejects identity and privilege injection rather than sending any write", async () => {
    signedIn();
    for (const forged of [
      { id: "student-b" }, { email: "other@example.com" }, { role: "organizer" }, { roles: ["organizer"] },
      { cvUrl: "https://example.com/cv.pdf" }, { cvStoragePath: "student-b/cv.pdf" },
    ]) {
      const response = await putProfile(request("/api/profile", "PUT", { ...profileInput, ...forged }));
      expect(response.status).toBe(400);
    }
    expect(createServerSupabaseClient).not.toHaveBeenCalled();
  });

  it("updates allowed columns for the caller and preserves the first completion timestamp", async () => {
    signedIn();
    const first = selectResult(profileRow);
    const noNewCompletion = selectResult(null);
    const edit = selectResult(profileRow);
    const update = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(noNewCompletion).mockReturnValueOnce(edit);
    const from = vi.fn().mockReturnValue({ update });
    database({ from });

    for (let index = 0; index < 2; index++) {
      const response = await putProfile(request("/api/profile", "PUT", profileInput));
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ profile: { onboardingCompletedAt: acceptedAt } });
    }
    expect(update).toHaveBeenNthCalledWith(1, expect.objectContaining({ onboarding_completed_at: expect.any(String) }));
    expect(update).toHaveBeenNthCalledWith(3, {
      full_name: profileInput.fullName,
      program_category: "mba",
      program_detail: null,
      graduation_year: 2027,
      prior_industry: "Retail",
      target_industry: "Technology",
      experience: profileInput.experience,
      bio: null,
      interests: [],
      skills: [],
      discoverable_opt_in: false,
    });
    expect(first.is).toHaveBeenCalledWith("onboarding_completed_at", null);
    expect(edit.eq).toHaveBeenCalledExactlyOnceWith("id", user.userId);
    expect(from.mock.calls).toEqual([["profiles"], ["profiles"], ["profiles"]]);
  });

  it("rejects invalid demographic updates before opening storage", async () => {
    signedIn();
    expect((await putProfile(request("/api/profile", "PUT", { ...profileInput, graduationYear: 2041 }))).status).toBe(400);
    expect(createServerSupabaseClient).not.toHaveBeenCalled();
  });

  it.each([
    { program_category: "other_needs_review", program_detail: null },
    { program_category: "one_year_masters", program_detail: "Unlisted degree" },
  ])("saves unrelated edits without writing the existing %o declaration", async (legacy) => {
    signedIn();
    const saved = selectResult({ ...profileRow, ...legacy, bio: "Updated bio" });
    const update = vi.fn().mockReturnValue(saved);
    database({ from: vi.fn().mockReturnValue({ update }) });
    const response = await putProfile(request("/api/profile", "PUT", { ...profileEditFields, bio: "Updated bio" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      profile: { programCategory: legacy.program_category, programDetail: legacy.program_detail, bio: "Updated bio" },
    });
    expect(update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ bio: "Updated bio" }));
    const [writtenFields] = update.mock.calls[0]!;
    expect(writtenFields).not.toHaveProperty("program_category");
    expect(writtenFields).not.toHaveProperty("program_detail");
    expect(writtenFields).not.toHaveProperty("onboarding_completed_at");
    expect(saved.eq).toHaveBeenCalledWith("id", user.userId);
    expect(saved.not.mock.calls).toEqual([
      ["onboarding_completed_at", "is", null],
      ["program_category", "is", null],
    ]);
  });

  it("cannot complete onboarding without selecting a degree program", async () => {
    signedIn();
    const update = vi.fn().mockReturnValue(selectResult(null));
    database({ from: vi.fn().mockReturnValue({ update }) });
    const response = await putProfile(request("/api/profile", "PUT", profileEditFields));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ fieldErrors: { programCategory: expect.any(Array) } });
    expect(update).toHaveBeenCalledTimes(1);
  });

  it.each([
    { programCategory: "other_needs_review" },
    { programCategory: "one_year_masters", programDetail: "Unlisted degree" },
    { programCategory: undefined, programDetail: "Unlisted degree" },
  ])("rejects attempts to write a legacy program or its detail: %o", async (program) => {
    signedIn();
    const response = await putProfile(request("/api/profile", "PUT", { ...profileInput, ...program }));
    expect(response.status).toBe(400);
    expect(createServerSupabaseClient).not.toHaveBeenCalled();
  });

  it("tells a student why their program is locked after their team has requested registration", async () => {
    signedIn();
    const message = "Your degree program cannot change after your team has requested registration. Contact the organizers.";
    const rejected = selectResult(null, { message });
    database({ from: vi.fn().mockReturnValue({ update: vi.fn().mockReturnValue(rejected) }) });

    const response = await putProfile(request("/api/profile", "PUT", profileInput));

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "program_locked", message });
  });

  it("returns the public non-binding provisional notice without exposing any acceptance", async () => {
    const documents = selectResult([]);
    const from = vi.fn().mockReturnValue(documents);
    database({ from });

    const response = await getAgreements();
    expect(await response.json()).toMatchObject({
      agreements: [{ version: "0.1-provisional", isBinding: false }], acceptances: [],
    });
    expect(from).toHaveBeenCalledExactlyOnceWith("agreements");
    expect(documents.eq).toHaveBeenCalledWith("publication_status", "approved");
  });

  it("scopes acceptance history to the signed-in user and event", async () => {
    signedIn();
    const documents = selectResult([{ ...approvedAgreement, title: "Participation terms", body_markdown: "Approved terms." }]);
    const receipts = selectResult([{ agreement_id: agreementId, accepted_at: acceptedAt }]);
    database({ from: vi.fn().mockReturnValueOnce(documents).mockReturnValueOnce(receipts) });

    const response = await getAgreements();
    expect(await response.json()).toMatchObject({
      agreements: [{ id: agreementId, version: approvedAgreement.version, isBinding: true }],
      acceptances: [{ agreementId, acceptedAt }],
    });
    expect(receipts.eq.mock.calls).toEqual([["event_id", DEFAULT_EVENT_ID], ["user_id", user.userId]]);
  });

  it("does not allow non-participants or accept caller-supplied consent identities", async () => {
    signedIn(["judge"]);
    expect((await acceptAgreement(request("/api/agreements/accept", "POST", { agreementId }))).status).toBe(403);
    signedIn();
    expect((await acceptAgreement(request("/api/agreements/accept", "POST", {
      agreementId, userId: "student-b", acceptedAt,
    }))).status).toBe(400);
    expect(createServerSupabaseClient).not.toHaveBeenCalled();
  });

  it("rejects drafts (and missing or out-of-event agreements) before writing acceptance", async () => {
    signedIn();
    const lookup = selectResult(null);
    const from = vi.fn().mockReturnValue(lookup);
    database({ from });
    const response = await acceptAgreement(request("/api/agreements/accept", "POST", { agreementId }));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "agreement_not_approved" });
    expect(lookup.eq.mock.calls).toEqual([["event_id", DEFAULT_EVENT_ID], ["id", agreementId], ["publication_status", "approved"]]);
    expect(from).toHaveBeenCalledExactlyOnceWith("agreements");
  });

  it("records approved version consent for the participant and returns its canonical receipt", async () => {
    signedIn();
    const lookup = selectResult(approvedAgreement);
    const receipt = selectResult({ accepted_at: acceptedAt });
    const upsert = vi.fn().mockResolvedValue({ error: null });
    database({ from: (table: string) => table === "agreements" ? lookup : { ...receipt, upsert } });

    const response = await acceptAgreement(request("/api/agreements/accept", "POST", { agreementId }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ accepted: true, agreementId, version: "1.2", acceptedAt, isBinding: true });
    expect(upsert).toHaveBeenCalledExactlyOnceWith(
      { event_id: DEFAULT_EVENT_ID, agreement_id: agreementId, user_id: user.userId },
      { onConflict: "agreement_id,user_id", ignoreDuplicates: true },
    );
    expect(receipt.eq).toHaveBeenCalledWith("user_id", user.userId);
  });

  it("signs out the current browser session and reports backend errors", async () => {
    signedIn();
    const authSignOut = vi.fn().mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: new Error("unavailable") });
    database({ auth: { signOut: authSignOut } });
    const response = await signOut();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ signedOut: true });
    expect(authSignOut).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
    expect((await signOut()).status).toBe(503);
  });
});

describe("private CV HTTP handlers", () => {
  function pdfRequest(file?: File) {
    const body = new FormData();
    if (file) body.set("file", file);
    return new Request("http://localhost/api/profile/cv", { method: "POST", body });
  }

  function downloadRequest(target?: string) {
    const url = new URL("http://localhost/api/profile/cv");
    if (target) url.searchParams.set("userId", target);
    return new Request(url, { headers: { "x-role": "organizer" } });
  }

  it("requires authentication for uploading, downloading and removing", async () => {
    expect((await uploadCv(pdfRequest())).status).toBe(401);
    expect((await getCv(downloadRequest())).status).toBe(401);
    expect((await deleteCv()).status).toBe(401);
    expect(createServiceRoleSupabaseClient).not.toHaveBeenCalled();
  });

  it("rejects missing, oversized or spoofed PDFs before contacting storage", async () => {
    signedIn();
    for (const file of [
      undefined,
      new File(["not a PDF"], "fake.pdf", { type: "application/pdf" }),
      new File(["%PDF-1.7"], "wrong-type.pdf", { type: "text/plain" }),
      new File(["%PDF-", new Uint8Array(CV_MAX_BYTES)], "oversized.pdf", { type: "application/pdf" }),
    ]) {
      expect((await uploadCv(pdfRequest(file))).status).toBe(400);
    }
    expect(createServiceRoleSupabaseClient).not.toHaveBeenCalled();
  });

  it("rejects oversized declared multipart requests without parsing the body", async () => {
    signedIn();
    const oversized = new Request("http://localhost/api/profile/cv", {
      method: "POST", headers: { "Content-Length": String(4 * 1024 * 1024 + 256 * 1024 + 1) },
    });
    const parse = vi.spyOn(oversized, "formData");
    const response = await uploadCv(oversized);
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "payload_too_large" });
    expect(parse).not.toHaveBeenCalled();
    expect(createServiceRoleSupabaseClient).not.toHaveBeenCalled();
  });

  it("uploads a PDF only to the session user's private key and records its metadata", async () => {
    signedIn();
    const upload = vi.fn().mockResolvedValue({ error: null });
    const bucket = vi.fn().mockReturnValue({ upload });
    const update = vi.fn().mockReturnValue(selectResult({ id: user.userId }));
    database({ from: () => ({ ...selectResult({ id: user.userId }), update }) });
    database({ storage: { from: bucket } }, true);

    const pdf = new File(["%PDF-", new Uint8Array(4 * 1024 * 1024 - 5)], "synthetic.pdf", { type: "application/pdf" });
    const uploadRequest = pdfRequest(pdf);
    uploadRequest.headers.set("Content-Length", String(4 * 1024 * 1024 + 256 * 1024));
    const response = await uploadCv(uploadRequest);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ cvFilename: "synthetic.pdf", cvUploadedAt: expect.any(String) });
    expect(bucket).toHaveBeenCalledExactlyOnceWith(CV_BUCKET);
    expect(upload).toHaveBeenCalledExactlyOnceWith(
      `${user.userId}/cv.pdf`, expect.objectContaining({ name: "synthetic.pdf", type: "application/pdf" }),
      { upsert: true, contentType: "application/pdf" },
    );
    expect(update).toHaveBeenCalledExactlyOnceWith({
      cv_storage_path: `${user.userId}/cv.pdf`, cv_filename: "synthetic.pdf", cv_uploaded_at: expect.any(String),
    });
  });

  it("denies downloading another profile's CV to participants and organizers without MFA", async () => {
    for (const role of ["participant", "organizer"] as const) {
      signedIn([role]);
      expect((await getCv(downloadRequest(otherStudent))).status).toBe(403);
    }
    expect(createServiceRoleSupabaseClient).not.toHaveBeenCalled();
  });

  it.each([false, true])("signs the exact private object for owner or MFA organizer (organizer=%s)", async (organizer) => {
    vi.mocked(getAuthenticatedContext).mockResolvedValue({
      ...user, roles: organizer ? ["organizer"] : ["participant"], mfaLevel: organizer ? "aal2" : "aal1",
    });
    const target = organizer ? otherStudent : user.userId;
    const profile = selectResult({ cv_storage_path: `${target}/cv.pdf` });
    const createSignedUrl = vi.fn().mockResolvedValue({ data: { signedUrl: "https://storage.example.com/synthetic" } });
    database({ from: () => profile });
    database({ storage: { from: () => ({ createSignedUrl }) } }, true);
    const response = await getCv(downloadRequest(organizer ? target : undefined));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(profile.eq).toHaveBeenCalledExactlyOnceWith("id", target);
    expect(createSignedUrl).toHaveBeenCalledExactlyOnceWith(`${target}/cv.pdf`, 60, { download: "cv.pdf" });
  });

  it("does not sign nonexistent CVs, foreign object paths or records hidden by RLS", async () => {
    signedIn();
    const from = vi.fn();
    database({ storage: { from } }, true);
    for (const row of [null, { cv_storage_path: null }, { cv_storage_path: `${otherStudent}/cv.pdf` }]) {
      database({ from: () => selectResult(row) });
      expect((await getCv(downloadRequest())).status).toBe(404);
    }
    expect(from).not.toHaveBeenCalled();
  });

  it("removes only the caller's object and clears metadata only after storage succeeds", async () => {
    signedIn();
    const remove = vi.fn().mockResolvedValueOnce({ error: new Error("unavailable") }).mockResolvedValueOnce({ error: null });
    const result = selectResult(null);
    const update = vi.fn().mockReturnValue(result);
    database({ from: () => ({ update }) });
    database({ storage: { from: () => ({ remove }) } }, true);

    expect((await deleteCv()).status).toBe(503);
    expect(update).not.toHaveBeenCalled();
    const response = await deleteCv();
    expect(await response.json()).toEqual({ removed: true });
    expect(remove.mock.calls).toEqual([[[`${user.userId}/cv.pdf`]], [[`${user.userId}/cv.pdf`]]]);
    expect(update).toHaveBeenCalledExactlyOnceWith({ cv_storage_path: null, cv_filename: null, cv_uploaded_at: null });
    expect(result.eq).toHaveBeenCalledExactlyOnceWith("id", user.userId);
  });
});

describe("P0.2 public OTP HTTP handlers", () => {
  it("only sends an OTP to eligible addresses, leaving uninvited external requests indistinguishable", async () => {
    const signInWithOtp = vi.fn().mockResolvedValue({ error: null });
    database({ auth: { signInWithOtp } });
    database({ from: () => selectResult(null) }, true);
    const external = await requestOtp(request("/api/auth/request-otp", "POST", { email: "external@example.com" }));
    expect(signInWithOtp).not.toHaveBeenCalled();
    const student = await requestOtp(request("/api/auth/request-otp", "POST", { email: "  OTP.SYNTHETIC@umich.edu  " }));
    expect(student.status).toBe(200);
    expect(await external.json()).toEqual(await student.json());
    expect(signInWithOtp).toHaveBeenCalledExactlyOnceWith({
      email: "otp.synthetic@umich.edu", options: { shouldCreateUser: true },
    });
  });

  it("reports invalid or expired codes and does not provision profiles", async () => {
    const verify = vi.fn().mockResolvedValue({ data: { user: null }, error: { code: "otp_expired" } });
    const from = vi.fn();
    database({ auth: { verifyOtp: verify } });
    database({ from }, true);
    const response = await verifyOtp(request("/api/auth/verify-otp", "POST", { email: user.email, code: "123456" }));
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: "invalid_or_expired_code" });
    expect(from).not.toHaveBeenCalled();
  });

  it.each([[null, "/onboarding"], [acceptedAt, "/dashboard"]])(
    "provisions idempotently and routes verified students with completion %s to %s", async (completedAt, target) => {
      const verify = vi.fn().mockResolvedValue({ data: { user: { id: user.userId, email: user.email, email_confirmed_at: acceptedAt } }, error: null });
      database({ auth: { verifyOtp: verify } });
      const profile = { ...selectResult({ onboarding_completed_at: completedAt }), upsert: vi.fn().mockResolvedValue({ error: null }) };
      const roles = { ...selectResult([]), upsert: vi.fn().mockReturnValue(selectResult({ role: "participant" })) };
      database({ from: (table: string) => table === "profiles" ? profile : roles }, true);
      const response = await verifyOtp(request("/api/auth/verify-otp", "POST", { email: user.email, code: "123456" }));
      expect(await response.json()).toEqual({ verified: true, redirectTo: target });
      expect(verify).toHaveBeenCalledExactlyOnceWith({ email: user.email, token: "123456", type: "email" });
      expect(profile.upsert).toHaveBeenCalledWith({ id: user.userId, email: user.email }, { onConflict: "id", ignoreDuplicates: true });
      expect(roles.upsert).toHaveBeenCalledWith(
        { event_id: DEFAULT_EVENT_ID, user_id: user.userId, role: "participant" },
        { onConflict: "event_id,user_id,role", ignoreDuplicates: true },
      );
    },
  );

  it.each([
    { email: "unrelated@example.com", email_confirmed_at: acceptedAt },
    { email: user.email, email_confirmed_at: null },
  ])("rejects a provider response that does not confirm ownership of the requested address", async (providerUser) => {
    const authSignOut = vi.fn().mockResolvedValue({ error: null });
    const from = vi.fn();
    database({ from }, true);
    database({ auth: {
      verifyOtp: vi.fn().mockResolvedValue({ data: { user: { id: user.userId, ...providerUser } }, error: null }),
      signOut: authSignOut,
    } });
    const response = await verifyOtp(request("/api/auth/verify-otp", "POST", { email: user.email, code: "123456" }));
    expect(response.status).toBe(403);
    expect(from).not.toHaveBeenCalled();
    expect(authSignOut).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
  });

  it("signs back out when an external judge invite is no longer valid", async () => {
    const authSignOut = vi.fn().mockResolvedValue({ error: null });
    database({ auth: {
      verifyOtp: vi.fn().mockResolvedValue({
        data: { user: { id: user.userId, email: "external@example.com", email_confirmed_at: acceptedAt } }, error: null,
      }),
      signOut: authSignOut,
    } });
    const profile = { upsert: vi.fn().mockResolvedValue({ error: null }) };
    const roles = { ...selectResult([]), upsert: vi.fn() };
    database({
      from: (table: string) => table === "profiles" ? profile : roles,
      rpc: vi.fn().mockResolvedValue({ data: false, error: null }),
    }, true);
    const response = await verifyOtp(request("/api/auth/verify-otp", "POST", { email: "external@example.com", code: "123456" }));
    expect(response.status).toBe(403);
    expect(roles.upsert).not.toHaveBeenCalled();
    expect(authSignOut).toHaveBeenCalledWith({ scope: "local" });
  });
});
