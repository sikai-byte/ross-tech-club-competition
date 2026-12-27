const BLOCKER_LABELS: Record<string, string> = {
  team_size: "needs exactly 4 accepted members",
  undeclared_program: "a member has not declared a program",
  missing_agreement: "a member has not accepted the approved agreement",
  registration_closed: "registration is not open",
  registration_not_open: "registration has not opened yet",
  deadline_passed: "the registration deadline has passed",
  capacity: "registration capacity would be exceeded",
  needs_review: "a member needs eligibility review",
  composition: "one-year master's teams need at least 2 MBAs",
};

const ERROR_MESSAGES: Record<string, string> = {
  not_authorized: "You are not authorized to do that.",
  reason_required: "Enter a reason; it is recorded in the audit log.",
  invalid_input: "Check the form and try again.",
  invalid_transition: "That change is not available for the team's current status.",
  no_members_to_reinstate: "Every member of this team has moved on, so there is no one to reinstate.",
  invitation_not_pending: "That invitation is no longer pending.",
  account_not_found: "No account has that email. They must sign in once before being granted access.",
  already_organizer: "That account is already an organizer.",
  not_an_organizer: "That account is not an active organizer.",
  last_organizer: "At least one organizer must keep access.",
};

export const NOTICE_MESSAGES: Record<string, string> = {
  team_updated: "Team updated.",
  invitation_revoked: "Invitation revoked.",
  access_granted: "Organizer access granted.",
  access_revoked: "Organizer access revoked.",
};

/** Maps the codes raised by the organizer database functions to organizer-facing text. */
export function describeError(raw: string): string {
  const [code = "", detail] = raw.split(":");
  if (code === "ineligible" || code === "override_required") {
    const reasons = (detail ?? "")
      .split(",")
      .map((item) => BLOCKER_LABELS[item] ?? item)
      .join("; ");
    return code === "ineligible"
      ? `Cannot register: ${reasons}. These rules cannot be overridden.`
      : `Registering needs an exception because ${reasons}. Tick "Grant exception" and give a reason.`;
  }
  return ERROR_MESSAGES[code] ?? "The change could not be saved. Try again.";
}
