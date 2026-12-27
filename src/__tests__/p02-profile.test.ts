import { describe, expect, it } from "vitest";
import { computeDashboardNextAction, profileUpdateSchema } from "@/lib/domain/profile";
import { getBindingAgreementStatus } from "@/lib/data/agreements";
import { PROVISIONAL_AGREEMENT_DEFAULT } from "@/lib/config/agreements";

const profileFields = {
  fullName: "Alex Synthetic", programCategory: "mba", skills: [], interests: [], discoverableOptIn: false,
};

describe("profile validation", () => {
  it("accepts optional omissions and trims submitted names and tags", () => {
    expect(profileUpdateSchema.parse({ ...profileFields, fullName: "  Alex Synthetic  ", skills: [" CAD "] }))
      .toEqual({ ...profileFields, skills: ["CAD"] });
  });

  it("rejects missing/unknown degree programs, whitespace names, oversized fields and empty tags", () => {
    for (const patch of [
      { programCategory: undefined }, { programCategory: "organizer" }, { fullName: " " },
      { fullName: "s".repeat(121) }, { programDetail: "s".repeat(121) }, { experience: "s".repeat(501) },
      { bio: "s".repeat(501) }, { skills: [" "] }, { interests: ["s".repeat(51)] }, { skills: Array(16).fill("CAD") },
    ]) {
      expect(profileUpdateSchema.safeParse({ ...profileFields, ...patch }).success).toBe(false);
    }
  });

  it.each(["remote_mba", "weekend_mba"])("accepts the %s category", (programCategory) => {
    expect(profileUpdateSchema.parse({ ...profileFields, programCategory })).toMatchObject({ programCategory });
  });

  it.each([
    { programCategory: "other_needs_review" },
    { programCategory: "one_year_masters" },
    { programCategory: "one_year_masters", programDetail: "Unlisted degree" },
  ])("rejects a removed fallback choice: %o", (program) => {
    expect(profileUpdateSchema.safeParse({ ...profileFields, ...program }).success).toBe(false);
  });

  it("accepts a listed master's degree", () => {
    const program = { programCategory: "one_year_masters", programDetail: "Master of Accounting (MAcc)" };
    expect(profileUpdateSchema.parse({ ...profileFields, ...program })).toMatchObject(program);
  });

  it("trims industry fields and accepts or clears a valid graduation year", () => {
    expect(profileUpdateSchema.parse({ ...profileFields, graduationYear: 2027, priorIndustry: " Retail ", targetIndustry: " Tech " }))
      .toMatchObject({ graduationYear: 2027, priorIndustry: "Retail", targetIndustry: "Tech" });
    expect(profileUpdateSchema.parse({ ...profileFields, graduationYear: null })).toMatchObject({ graduationYear: null });
  });

  it.each([
    { graduationYear: 2019 }, { graduationYear: 2041 }, { graduationYear: 2027.5 }, { graduationYear: "2027" },
    { priorIndustry: "x".repeat(121) }, { targetIndustry: "x".repeat(121) },
  ])("rejects invalid demographics: %o", (fields) => {
    expect(profileUpdateSchema.safeParse({ ...profileFields, ...fields }).success).toBe(false);
  });
});

describe("dashboard next action", () => {
  const input = {
    profile: { programCategory: "mba" as const, onboardingCompletedAt: "2027-01-20T00:00:00Z" },
    participant: true,
    team: null,
    registrationOpen: true,
    teamDiscoveryEnabled: true,
    hasBindingAgreement: false,
    bindingAgreementAccepted: false,
  };

  it("shows which profile or team step comes next without confirming eligibility based on email", () => {
    expect(computeDashboardNextAction(input)).toMatchObject({ teamStatusLabel: "Find a team", eligibilityLabel: "Eligible · self-declared" });
    expect(computeDashboardNextAction({ ...input, profile: { programCategory: null, onboardingCompletedAt: null } }))
      .toMatchObject({ eligibilityLabel: "Degree program required", nextAction: expect.stringContaining("Complete your profile") });
    expect(computeDashboardNextAction({ ...input, profile: { ...input.profile, programCategory: "other_needs_review" } }))
      .toMatchObject({ eligibilityLabel: "Organizer review required", nextAction: expect.stringContaining("organizer eligibility review") });
    expect(computeDashboardNextAction({ ...input, participant: false })).toMatchObject({ teamStatusLabel: "Not participating" });
  });

  it("distinguishes incomplete teams, agreement gating, pending review, registered and closed", () => {
    const forming = { status: "forming", memberCount: 4 } as const;
    expect(computeDashboardNextAction({ ...input, team: { ...forming, memberCount: 2 } }).teamStatusLabel).toBe("Team forming — 2/4");
    expect(computeDashboardNextAction({ ...input, team: forming })).toMatchObject({
      teamStatusLabel: "Awaiting agreement",
      nextAction: expect.stringContaining("Wait for organizers"),
    });
    expect(computeDashboardNextAction({ ...input, team: forming, hasBindingAgreement: true }).nextAction).toMatch(/review and accept/i);
    expect(computeDashboardNextAction({ ...input, team: { status: "pending_review", memberCount: 4 } }).teamStatusLabel).toBe("Pending review");
    expect(computeDashboardNextAction({ ...input, registrationOpen: false, team: { status: "locked", memberCount: 4 } }).teamStatusLabel).toBe("Registered");
    expect(computeDashboardNextAction({ ...input, registrationOpen: false }).teamStatusLabel).toBe("Registration closed");
  });

  it.each([false, undefined])("does not recommend team discovery when the feature flag is %s", (teamDiscoveryEnabled) => {
    expect(computeDashboardNextAction({ ...input, teamDiscoveryEnabled })).toMatchObject({
      teamStatusLabel: "Team discovery not yet open",
      nextAction: "Your profile is ready. You can find or form a team once organizers enable team discovery.",
    });
  });

  it("does not count provisional or old terms as acceptance of the current binding version", () => {
    const binding = { ...PROVISIONAL_AGREEMENT_DEFAULT, id: "current", version: "2.0", isBinding: true, publicationStatus: "approved" as const };
    const acceptances = [{ agreementId: "previous", acceptedAt: "2027-01-20T00:00:00Z" }];
    expect(getBindingAgreementStatus({ agreements: [PROVISIONAL_AGREEMENT_DEFAULT], acceptances }).hasBindingAgreement).toBe(false);
    expect(getBindingAgreementStatus({ agreements: [binding], acceptances }).bindingAgreementAccepted).toBe(false);
    expect(getBindingAgreementStatus({ agreements: [binding], acceptances: [{ ...acceptances[0]!, agreementId: "current" }] }))
      .toMatchObject({ bindingAgreementAccepted: true, label: "Accepted · v2.0" });
  });
});
