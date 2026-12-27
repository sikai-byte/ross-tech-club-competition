import { describe, expect, it } from "vitest";
import {
  APPROVED_EVENT_DEFAULTS,
  APPROVED_MILESTONES_DEFAULTS,
  APPROVED_SPONSORS_DEFAULTS,
  filterApprovedMilestones,
  filterApprovedSponsors,
} from "@/lib/config/event-defaults";
import { getFeatureFlags } from "@/lib/config/feature-flags";

describe("Public Event Defaults & Feature Flags (R0 Guardrails)", () => {
  it("disables all R1+ features by default in R0", () => {
    const flags = getFeatureFlags({});
    expect(flags).toEqual({
      registrationEnabled: false,
      teamDiscoveryEnabled: false,
      participantResourcesEnabled: false,
      round1SubmissionsEnabled: false,
      finalsWorkflowEnabled: false,
      closeoutWorkflowEnabled: false,
    });
  });

  it("keeps registration disabled and uses approved prize copy in default event config", () => {
    expect(APPROVED_EVENT_DEFAULTS.registrationEnabled).toBe(false);
    expect(APPROVED_EVENT_DEFAULTS.prizeCopy).toBe("Thousands of dollars in cash prizes");
    expect(APPROVED_EVENT_DEFAULTS.contactEmails).toEqual([
      "sikai@umich.edu",
      "sajalp@umich.edu",
      "rvdiora@umich.edu",
    ]);
  });

  it("publishes only approved milestones and excludes draft dates", () => {
    const withDraft = [
      ...APPROVED_MILESTONES_DEFAULTS,
      {
        id: "draft-ms",
        eventId: APPROVED_EVENT_DEFAULTS.id,
        title: "Unapproved Draft Deadline",
        startsAt: null,
        endsAt: null,
        displayLabel: "TBD",
        location: null,
        externalUrl: null,
        sortOrder: 99,
        publicationStatus: "draft" as const,
      },
    ];

    const visible = filterApprovedMilestones(withDraft);
    expect(visible.length).toBe(8);
    expect(visible.every((m) => m.publicationStatus === "approved")).toBe(true);
    expect(APPROVED_EVENT_DEFAULTS.registrationCloseAt).toBe("2027-01-21T23:59:00-05:00");
  });

  it("publishes Cognition as confirmed technology partner and never hardcodes Paradromics as title sponsor", () => {
    const visible = filterApprovedSponsors(APPROVED_SPONSORS_DEFAULTS);
    expect(visible.some((s) => s.name.includes("Cognition"))).toBe(true);
    expect(visible.some((s) => s.name.toLowerCase().includes("paradromics"))).toBe(false);
  });
});
