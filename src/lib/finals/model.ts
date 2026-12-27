export const FINALS_CRITERIA = [
  "Working prototype",
  "Business value",
  "Use of Devin",
  "Pitch / demo",
  "Extensibility",
] as const;

export const FINALS_WEIGHTS = [30, 25, 15, 15, 15] as const;

const URL_MAX_LENGTH = 2000;
const GITHUB_SEGMENT = /^[A-Za-z0-9_.-]+$/;
const EPSILON = 1e-9;

/**
 * Validates an HTTPS web URL purely by syntax/scheme without making any network request.
 */
export function isSafeHttpsUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > URL_MAX_LENGTH || /[\s\\]/.test(trimmed)) return false;
  if (!/^https:\/\//i.test(trimmed)) return false;
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

/**
 * Validates a GitHub repository HTTPS URL without making any network request.
 */
export function isGitHubRepoUrl(value: string): boolean {
  if (!isSafeHttpsUrl(value)) return false;
  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase();
    if (host !== "github.com" && host !== "www.github.com") return false;
    const segments = url.pathname.split("/").filter(Boolean);
    return segments.length >= 2 && GITHUB_SEGMENT.test(segments[0]!) && GITHUB_SEGMENT.test(segments[1]!);
  } catch {
    return false;
  }
}

export interface FinalsScheduleSlot {
  slot_order: number;
  starts_at: string;
  ends_at: string;
  room: string;
  notes: string;
}

export interface FinalsSubmissionSummary {
  id: string;
  version: number;
  created_at: string;
  late: boolean;
  repo_url: string;
  walkthrough_url: string;
  live_demo_url: string | null;
}

export interface FinalsSubmissionDetail extends FinalsSubmissionSummary {
  demo_instructions: string;
  access_checked_at: string | null;
  access_notes?: string;
  frozen_at?: string | null;
}

export interface FinalsGalleryState {
  public_title: string;
  public_summary: string;
  share_walkthrough: boolean;
  share_live_demo: boolean;
  team_consented_at: string | null;
  organizer_approved_at: string | null;
}

export interface FinalsAward {
  id: string;
  category: "main" | "special";
  rank_order: number;
  label: string;
  cash_amount_cents: number | null;
  sponsor_confirmed: boolean;
  notes?: string;
  team_id?: string;
  team_number?: number;
  team_name?: string;
}

export interface ParticipantFinals {
  number: number;
  name: string;
  isFinalist: boolean;
  deadline: string | null;
  liveDemoRequested: boolean;
  canSubmit: boolean;
  canManageConsent: boolean;
  schedule: FinalsScheduleSlot | null;
  current: FinalsSubmissionDetail | null;
  history: FinalsSubmissionSummary[];
  gallery: FinalsGalleryState | null;
  awards: FinalsAward[];
  resultsPublished: boolean;
  galleryPublished: boolean;
}

export interface JudgeFinalsReview {
  id: string;
  number: number;
  name: string;
  due_at: string;
  rubric_version: number;
  weights: number[];
  scores: number[] | null;
  notes: string;
  submitted_at: string | null;
  closed: boolean;
  submission: {
    version: number;
    created_at: string;
    repo_url: string;
    walkthrough_url: string;
    live_demo_url: string | null;
    demo_instructions: string;
    access_notes: string;
  };
  schedule: FinalsScheduleSlot | null;
}

export interface OrganizerFinalsReview {
  id: string;
  judge_id: string;
  email: string;
  state: "assigned" | "conflict" | "recused";
  due_at: string;
  notes: string;
  scores: number[] | null;
  submitted_at: string | null;
  reason: string | null;
  total: number | null;
  eligible: boolean;
}

export interface FinalsDeliberationTeam {
  id: string;
  number: number;
  name: string;
  confirmed: boolean;
  isFinalist: boolean;
  schedule: FinalsScheduleSlot | null;
  versions: FinalsSubmissionDetail[];
  reviews: OrganizerFinalsReview[];
  gallery: FinalsGalleryState | null;
  awards: FinalsAward[];
}

export interface FinalsDeliberation {
  settings: {
    submission_due_at: string;
    live_demo_requested: boolean;
    opened_at: string | null;
    results_published_at: string | null;
    gallery_published_at: string | null;
  } | null;
  rubrics: { id: string; version: number; weights: number[] }[];
  judges: { id: string; email: string }[];
  awards: (FinalsAward & { team_id: string; team_number: number; team_name: string })[];
  teams: FinalsDeliberationTeam[];
}

export interface PublicFinalsGallery {
  results_published_at: string | null;
  gallery_published_at: string | null;
  awards: {
    id: string;
    category: "main" | "special";
    rank_order: number;
    label: string;
    cash_amount_cents: number | null;
    sponsor_confirmed: boolean;
    team_number: number;
    team_name: string;
  }[];
  entries: {
    team_number: number;
    team_name: string;
    public_title: string;
    public_summary: string;
    walkthrough_url: string | null;
    live_demo_url: string | null;
  }[];
}

export interface FinalsReviewSummary {
  eligible: number;
  complete: number;
  excluded: number;
  average: number | null;
  prototypeAverage: number | null;
  businessValueAverage: number | null;
}

export type TieBreakStatus =
  | "none"
  | "broken_by_prototype"
  | "broken_by_business_value"
  | "tied_deliberation";

export interface RankedFinalsTeam {
  team: FinalsDeliberationTeam;
  stats: FinalsReviewSummary;
  rank: number | null;
  tieBreak: TieBreakStatus;
}

export function finalsReviewTotal(weights: number[], scores: number[] | null): number | null {
  if (!scores || scores.length !== weights.length || scores.some((score) => score < 1 || score > 5)) {
    return null;
  }
  return weights.reduce((sum, weight, index) => sum + weight * scores[index]!, 0) / 5;
}

export function summarizeFinalsReviews(reviews: OrganizerFinalsReview[]): FinalsReviewSummary {
  const eligible = reviews.filter((review) => review.eligible);
  const excluded = reviews.length - eligible.length;
  const complete = eligible.filter(
    (review) =>
      review.submitted_at !== null &&
      review.total !== null &&
      review.scores !== null &&
      review.scores.length === 5 &&
      review.scores.every((score) => score >= 1 && score <= 5)
  );
  if (!complete.length) {
    return {
      eligible: eligible.length,
      complete: 0,
      excluded,
      average: null,
      prototypeAverage: null,
      businessValueAverage: null,
    };
  }
  const average = complete.reduce((sum, review) => sum + Number(review.total!), 0) / complete.length;
  const prototypeAverage = complete.reduce((sum, review) => sum + review.scores![0]!, 0) / complete.length;
  const businessValueAverage = complete.reduce((sum, review) => sum + review.scores![1]!, 0) / complete.length;
  return {
    eligible: eligible.length,
    complete: complete.length,
    excluded,
    average,
    prototypeAverage,
    businessValueAverage,
  };
}

function approxEqual(a: number | null, b: number | null): boolean {
  if (a === null || b === null) return a === b;
  return Math.abs(a - b) <= EPSILON;
}

/**
 * Ranks finalist teams using only eligible completed reviews.
 * Tie-break order per PRD Section 5:
 *   1. Weighted average (descending)
 *   2. Working prototype criterion average (descending)
 *   3. Business value criterion average (descending)
 *   4. Explicit organizer/judge deliberation tie flag
 */
export function rankFinalsTeams(teams: FinalsDeliberationTeam[]): RankedFinalsTeam[] {
  const items = teams.map((team) => ({ team, stats: summarizeFinalsReviews(team.reviews) }));
  items.sort((a, b) => {
    const aHas = a.stats.average !== null;
    const bHas = b.stats.average !== null;
    if (aHas !== bHas) return aHas ? -1 : 1;
    if (!aHas || !bHas) return a.team.number - b.team.number;
    if (!approxEqual(a.stats.average, b.stats.average)) return b.stats.average! - a.stats.average!;
    if (!approxEqual(a.stats.prototypeAverage, b.stats.prototypeAverage)) {
      return b.stats.prototypeAverage! - a.stats.prototypeAverage!;
    }
    if (!approxEqual(a.stats.businessValueAverage, b.stats.businessValueAverage)) {
      return b.stats.businessValueAverage! - a.stats.businessValueAverage!;
    }
    return a.team.number - b.team.number;
  });

  const ranked: RankedFinalsTeam[] = [];
  for (let i = 0; i < items.length; i++) {
    const current = items[i]!;
    if (current.stats.average === null) {
      ranked.push({ ...current, rank: null, tieBreak: "none" });
      continue;
    }
    const prev = i > 0 ? ranked[i - 1]! : null;
    const exactTieWithPrev =
      prev !== null &&
      prev.stats.average !== null &&
      approxEqual(prev.stats.average, current.stats.average) &&
      approxEqual(prev.stats.prototypeAverage, current.stats.prototypeAverage) &&
      approxEqual(prev.stats.businessValueAverage, current.stats.businessValueAverage);

    const rank = exactTieWithPrev ? prev.rank : i + 1;
    ranked.push({ ...current, rank, tieBreak: "none" });
  }

  for (let i = 0; i < ranked.length; i++) {
    const current = ranked[i]!;
    if (current.stats.average === null) continue;
    const sameAverage = ranked.filter(
      (other, idx) => idx !== i && approxEqual(other.stats.average, current.stats.average)
    );
    if (!sameAverage.length) continue;
    const sameProto = sameAverage.filter((other) =>
      approxEqual(other.stats.prototypeAverage, current.stats.prototypeAverage)
    );
    if (!sameProto.length) {
      current.tieBreak = "broken_by_prototype";
    } else if (
      sameProto.some((other) =>
        approxEqual(other.stats.businessValueAverage, current.stats.businessValueAverage)
      )
    ) {
      current.tieBreak = "tied_deliberation";
    } else {
      current.tieBreak = "broken_by_business_value";
    }
  }

  return ranked;
}

export function formatCashAmount(cents: number | null): string | null {
  if (cents === null) return null;
  const dollars = cents / 100;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(dollars);
}
