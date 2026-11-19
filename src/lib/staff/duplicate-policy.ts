/**
 * Vocabulary for duplicate review.
 *
 * No imports, like note-policy.ts, so the client components that render a
 * review screen can use the same labels as the server queries without
 * dragging the database driver into the browser bundle.
 */

export const MATCH_REASONS = ["phone", "email", "phone_and_email"] as const;
export type MatchReason = (typeof MATCH_REASONS)[number];

export const CANDIDATE_STATUSES = [
  "open",
  "dismissed",
  "merged",
  "superseded",
] as const;
export type CandidateStatus = (typeof CANDIDATE_STATUSES)[number];

export const MATCH_REASON_LABELS: Record<MatchReason, string> = {
  phone: "the same phone number",
  email: "the same email address",
  phone_and_email: "the same phone number and email address",
};

export const CANDIDATE_STATUS_LABELS: Record<CandidateStatus, string> = {
  open: "Awaiting review",
  dismissed: "Different people",
  merged: "Merged",
  superseded: "Superseded by a later merge",
};

export function parseMatchReason(
  value: string | null | undefined,
): MatchReason | undefined {
  return MATCH_REASONS.find((r) => r === value);
}

export function parseCandidateStatus(
  value: string | null | undefined,
): CandidateStatus | undefined {
  return CANDIDATE_STATUSES.find((s) => s === value);
}

/**
 * Which of the two records should be kept, suggested rather than decided.
 *
 * The one with more submissions, and on a tie the one we have known longer.
 * Staff can always choose the other — the point of the suggestion is that
 * keeping the better-populated record makes the gap-filling on merge do less
 * guessing, not that the computer knows which person is real.
 */
export function suggestSurvivor<
  T extends { id: string; submissionCount: number; firstSeenAt: Date },
>(a: T, b: T): T {
  if (a.submissionCount !== b.submissionCount) {
    return a.submissionCount > b.submissionCount ? a : b;
  }
  if (a.firstSeenAt.getTime() !== b.firstSeenAt.getTime()) {
    return a.firstSeenAt.getTime() < b.firstSeenAt.getTime() ? a : b;
  }
  // Deterministic, so the suggestion does not move between renders.
  return a.id < b.id ? a : b;
}
