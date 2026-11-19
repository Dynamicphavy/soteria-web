/**
 * Turning what a staff member types into a search box into something we can
 * match against the database.
 *
 * Pure, and tested directly (search-terms.test.ts) — the phone handling in
 * particular is fiddly enough to be worth pinning down.
 */

/** Escapes `%` and `_` so a literal query cannot act as a LIKE wildcard. */
export function likeEscape(value: string): string {
  return value.replace(/([\\%_])/g, "\\$1");
}

/** Wraps a query as a case-insensitive "contains" pattern. */
export function containsPattern(query: string): string {
  return `%${likeEscape(query.trim())}%`;
}

/**
 * The digits of a phone query, in a form that will match a stored E.164
 * number.
 *
 * Phone numbers are stored as `+2348033941875`, but staff type what the
 * patient gave them: `0803 394 1875`, `803394`, `08033941875`. So we reduce
 * the query to digits and drop any Nigerian prefix, leaving a fragment that
 * can be matched with a trailing wildcard against the stored number.
 *
 * Returns `null` when there is nothing phone-like to search for, so the
 * caller can leave the phone clause out of the query entirely.
 */
export function phoneSearchFragment(query: string): string | null {
  const digits = query.replace(/\D/g, "");
  if (digits.length < 3) return null;

  let fragment = digits;
  if (fragment.startsWith("234")) fragment = fragment.slice(3);
  else if (fragment.startsWith("0")) fragment = fragment.slice(1);

  if (fragment.length < 3) return null;
  return fragment;
}

export type SearchTerms = {
  /** The raw trimmed query, or null if the box was empty. */
  text: string | null;
  /** `%…%` pattern for names and email addresses. */
  likePattern: string | null;
  /** Digits-only fragment for phone numbers, or null. */
  phoneFragment: string | null;
};

export function parseSearchTerms(raw: string | null | undefined): SearchTerms {
  const text = (raw ?? "").trim();
  if (!text) return { text: null, likePattern: null, phoneFragment: null };

  return {
    text,
    likePattern: containsPattern(text),
    phoneFragment: phoneSearchFragment(text),
  };
}

export const FOLLOW_UP_STATUSES = [
  "new",
  "in_progress",
  "contacted",
  "resolved",
] as const;

export type FollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number];

export const SUBMISSION_SOURCES = ["appointment", "contact"] as const;

export type SubmissionSource = (typeof SUBMISSION_SOURCES)[number];

/** Human-readable labels, used by the lookup UI and kept beside the values. */
export const FOLLOW_UP_LABELS: Record<FollowUpStatus, string> = {
  new: "New",
  in_progress: "In progress",
  contacted: "Contacted",
  resolved: "Resolved",
};

export const SOURCE_LABELS: Record<SubmissionSource, string> = {
  appointment: "Appointment",
  contact: "Contact",
};

/** Narrows an untrusted query-string value to a real status, or undefined. */
export function parseStatus(value: unknown): FollowUpStatus | undefined {
  return FOLLOW_UP_STATUSES.includes(value as FollowUpStatus)
    ? (value as FollowUpStatus)
    : undefined;
}

/** Narrows an untrusted query-string value to a real source, or undefined. */
export function parseSource(value: unknown): SubmissionSource | undefined {
  return SUBMISSION_SOURCES.includes(value as SubmissionSource)
    ? (value as SubmissionSource)
    : undefined;
}
