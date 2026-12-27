export interface FeatureFlags {
  /** R1: Public registration & team formation (disabled in R0) */
  registrationEnabled: boolean;
  /** R1: Opt-in participant teammate directory (disabled in R0) */
  teamDiscoveryEnabled: boolean;
  /** R2: Case packet, dataset, and Devin onboarding workspace (disabled in R0) */
  participantResourcesEnabled: boolean;
  /** R3: Round 1 PDF submissions & blind judging (disabled in R0) */
  round1SubmissionsEnabled: boolean;
  /** R4: Finalist repo/walkthrough links & live finals scoring (disabled in R0) */
  finalsWorkflowEnabled: boolean;
  /** R5: Closeout, approved showcase, and sponsor handoff (disabled in R0) */
  closeoutWorkflowEnabled: boolean;
}

function parseBoolFlag(value: string | undefined, fallback = false): boolean {
  if (value === undefined) return fallback;
  return value.toLowerCase() === "true";
}

/**
 * Release feature flags.
 * Per PRD Section 3 & Section 10: R1–R5 capabilities remain hidden/disabled in R0
 * so no nonfunctional decorative UI is exposed before organizer approval.
 */
export function getFeatureFlags(env: Record<string, string | undefined> = process.env): FeatureFlags {
  return {
    registrationEnabled: parseBoolFlag(env.NEXT_PUBLIC_FEATURE_REGISTRATION, false),
    teamDiscoveryEnabled: parseBoolFlag(env.NEXT_PUBLIC_FEATURE_TEAM_DISCOVERY, false),
    participantResourcesEnabled: parseBoolFlag(env.NEXT_PUBLIC_FEATURE_RESOURCES, false),
    round1SubmissionsEnabled: parseBoolFlag(env.NEXT_PUBLIC_FEATURE_ROUND1_SUBMISSIONS, false),
    finalsWorkflowEnabled: parseBoolFlag(env.NEXT_PUBLIC_FEATURE_FINALS, false),
    closeoutWorkflowEnabled: parseBoolFlag(env.NEXT_PUBLIC_FEATURE_CLOSEOUT, false),
  };
}
