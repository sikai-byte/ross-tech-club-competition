import { describe, expect, it } from "vitest";
import { createSyntheticMember } from "@/lib/dev/synthetic-fixtures";
import {
  evaluateTeamRegistrationEligibility,
  formatTeamNumber,
} from "@/lib/domain/eligibility";

describe("Team Registration Eligibility Rules (PRD P0.3)", () => {
  const openBase = {
    registrationEnabled: true,
    registrationCloseAt: new Date("2027-01-20T04:59:59Z"),
    maxRegisteredParticipants: 150,
    currentRegisteredParticipants: 20,
    now: new Date("2027-01-16T18:00:00Z"),
  };

  it("accepts a valid 4-MBA team", () => {
    const members = [1, 2, 3, 4].map((i) =>
      createSyntheticMember({
        userId: `u-${i}`,
        memberRole: i === 1 ? "captain" : "member",
        programCategory: "mba",
      })
    );

    const res = evaluateTeamRegistrationEligibility({ ...openBase, members });
    expect(res.eligible).toBe(true);
    expect(res.reasons).toEqual([]);
  });

  it("accepts a valid 2-MBA / 2-one-year-master's team", () => {
    const members = [
      createSyntheticMember({ userId: "u-1", memberRole: "captain", programCategory: "mba" }),
      createSyntheticMember({ userId: "u-2", programCategory: "mba" }),
      createSyntheticMember({ userId: "u-3", programCategory: "one_year_masters" }),
      createSyntheticMember({ userId: "u-4", programCategory: "one_year_masters" }),
    ];

    const res = evaluateTeamRegistrationEligibility({ ...openBase, members });
    expect(res.eligible).toBe(true);
  });

  it("rejects an invalid 1-MBA / 3-one-year-master's team", () => {
    const members = [
      createSyntheticMember({ userId: "u-1", memberRole: "captain", programCategory: "mba" }),
      createSyntheticMember({ userId: "u-2", programCategory: "one_year_masters" }),
      createSyntheticMember({ userId: "u-3", programCategory: "one_year_masters" }),
      createSyntheticMember({ userId: "u-4", programCategory: "one_year_masters" }),
    ];

    const res = evaluateTeamRegistrationEligibility({ ...openBase, members });
    expect(res.eligible).toBe(false);
    expect(res.reasons.some((r) => r.includes("at least 2 MBA"))).toBe(true);
  });

  it("rejects an incomplete 3-person team", () => {
    const members = [1, 2, 3].map((i) => createSyntheticMember({ userId: `u-${i}` }));
    const res = evaluateTeamRegistrationEligibility({ ...openBase, members });
    expect(res.eligible).toBe(false);
    expect(res.reasons.some((r) => r.includes("exactly 4 accepted members"))).toBe(true);
  });

  it("rejects duplicate membership in another team", () => {
    const members = [
      createSyntheticMember({ userId: "u-1", activeAcceptedTeamCountInEvent: 2 }),
      createSyntheticMember({ userId: "u-2" }),
      createSyntheticMember({ userId: "u-3" }),
      createSyntheticMember({ userId: "u-4" }),
    ];

    const res = evaluateTeamRegistrationEligibility({ ...openBase, members });
    expect(res.eligible).toBe(false);
    expect(res.reasons.some((r) => r.includes("more than one team"))).toBe(true);
  });

  it("rejects missing binding agreement consent", () => {
    const members = [
      createSyntheticMember({ userId: "u-1", acceptedBindingAgreement: false }),
      createSyntheticMember({ userId: "u-2" }),
      createSyntheticMember({ userId: "u-3" }),
      createSyntheticMember({ userId: "u-4" }),
    ];

    const res = evaluateTeamRegistrationEligibility({ ...openBase, members });
    expect(res.eligible).toBe(false);
    expect(res.reasons.some((r) => r.includes("participation agreement"))).toBe(true);
  });

  it("rejects when capacity is reached or cutoff passed, unless organizer override is granted", () => {
    const members = [1, 2, 3, 4].map((i) => createSyntheticMember({ userId: `u-${i}` }));

    const fullRes = evaluateTeamRegistrationEligibility({
      ...openBase,
      currentRegisteredParticipants: 148,
      members,
    });
    expect(fullRes.eligible).toBe(false);
    expect(fullRes.reasons.some((r) => r.includes("capacity"))).toBe(true);

    const lateRes = evaluateTeamRegistrationEligibility({
      ...openBase,
      now: new Date("2027-01-20T05:00:01Z"),
      members,
    });
    expect(lateRes.eligible).toBe(false);
    expect(lateRes.reasons.some((r) => r.includes("deadline has passed"))).toBe(true);

    const overrideRes = evaluateTeamRegistrationEligibility({
      ...openBase,
      currentRegisteredParticipants: 148,
      now: new Date("2027-01-20T05:00:01Z"),
      hasOrganizerOverride: true,
      members,
    });
    expect(overrideRes.eligible).toBe(true);
  });

  it("formats non-identifying team numbers with zero padding", () => {
    expect(formatTeamNumber(14)).toBe("Team 014");
    expect(formatTeamNumber(null)).toBe("Unassigned");
  });
});
