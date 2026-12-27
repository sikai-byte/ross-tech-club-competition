export const ROUND1_CRITERIA = ["Problem insight", "Solution design", "Architecture / data model", "Plan to use Devin", "Scalability"];
export const ROUND1_WEIGHTS = [25, 25, 25, 15, 10];
export const ROUND1_BUCKET = "round1-submissions";
export const ROUND1_MAX_BYTES = 3 * 1024 * 1024;
export const ROUND1_MAX_PAGES = 5;

export interface Paper {
  id: string;
  version: number;
  created_at: string;
  late: boolean;
}

export interface ParticipantRound1 {
  number: number;
  deadline: string | null;
  canSubmit: boolean;
  current: Paper | null;
  history: Paper[];
  outcome: "finalist" | "not_selected" | null;
}

export interface JudgeReview {
  id: string;
  number: number;
  due_at: string;
  rubric_version: number;
  weights: number[];
  scores: number[] | null;
  notes: string;
  submitted_at: string | null;
  closed: boolean;
}

interface OrganizerReview {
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

export interface Deliberation {
  settings: { submission_due_at: string; opened_at: string | null; published_at: string | null } | null;
  rubrics: { id: string; version: number; weights: number[] }[];
  judges: { id: string; email: string }[];
  teams: {
    id: string; number: number; name: string; confirmed: boolean; selected: boolean;
    versions: (Paper & { pages: number; anonymity_checked_at: string | null; frozen_at: string | null })[];
    reviews: OrganizerReview[];
  }[];
}

export function summarizeReviews(reviews: OrganizerReview[]) {
  const eligible = reviews.filter((review) => review.eligible);
  const complete = eligible.filter((review) => review.submitted_at !== null && review.total !== null);
  return {
    eligible: eligible.length,
    complete: complete.length,
    average: complete.length ? complete.reduce((sum, review) => sum + review.total!, 0) / complete.length : null,
  };
}

export function reviewTotal(weights: number[], scores: number[] | null) {
  if (!scores || scores.length !== weights.length || scores.some((score) => score < 1 || score > 5)) return null;
  return weights.reduce((sum, weight, index) => sum + weight * scores[index]!, 0) / 5;
}
