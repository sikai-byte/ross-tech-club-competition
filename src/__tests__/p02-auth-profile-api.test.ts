import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getProfile, PUT as putProfile } from "@/app/api/profile/route";
import { GET as getProfileById } from "@/app/api/profiles/[id]/route";
import { GET as getAgreements } from "@/app/api/agreements/route";
import { POST as acceptAgreement } from "@/app/api/agreements/accept/route";
import { POST as requestOtp } from "@/app/api/auth/request-otp/route";
import { POST as verifyOtp } from "@/app/api/auth/verify-otp/route";
import { POST as signOut } from "@/app/api/auth/sign-out/route";
import { DEFAULT_EVENT_ID } from "@/lib/config/event-defaults";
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
const profileRow = {
  id: user.userId,
  email: user.email,
  full_name: "Alice Synthetic",
  program_category: "mba",
  program_detail: null,
  experience: "Prototyping",
  bio: null,
  skills: [],
  interests: [],
  discoverable_opt_in: false,
  onboarding_completed_at: acceptedAt,
};
const profileInput = {
  fullName: profileRow.full_name,
  programCategory: "mba",
  skills: [],
  interests: [],
  discoverableOptIn: false,
  experience: profileRow.experience,
};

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
        profile: { id: user.userId, email: user.email, experience: profileRow.experience },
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
    for (const forged of [{ id: "student-b" }, { email: "other@example.com" }, { role: "organizer" }, { roles: ["organizer"] }]) {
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
      const verify = vi.fn().mockResolvedValue({ data: { user: { id: user.userId } }, error: null });
      database({ auth: { verifyOtp: verify } });
      const profile = { ...selectResult({ onboarding_completed_at: completedAt }), upsert: vi.fn().mockResolvedValue({ error: null }) };
      const roles = { ...selectResult([]), upsert: vi.fn().mockReturnValue(selectResult({ role: "participant" })) };
      database({ from: (table: string) => table === "profiles" ? profile : roles }, true);
      const response = await verifyOtp(request("/api/auth/verify-otp", "POST", { email: user.email, code: "123456" }));
      expect(await response.json()).toEqual({ verified: true, redirectTo: target });
      expect(profile.upsert).toHaveBeenCalledWith({ id: user.userId, email: user.email }, { onConflict: "id", ignoreDuplicates: true });
      expect(roles.upsert).toHaveBeenCalledWith(
        { event_id: DEFAULT_EVENT_ID, user_id: user.userId, role: "participant" },
        { onConflict: "event_id,user_id,role", ignoreDuplicates: true },
      );
    },
  );

  it("signs back out when an external judge invite is no longer valid", async () => {
    const authSignOut = vi.fn().mockResolvedValue({ error: null });
    database({ auth: {
      verifyOtp: vi.fn().mockResolvedValue({ data: { user: { id: user.userId } }, error: null }),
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
