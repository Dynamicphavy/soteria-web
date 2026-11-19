/**
 * Dates and phone numbers as staff should read them.
 *
 * Everything is formatted in **Africa/Lagos**, explicitly, rather than in
 * whatever timezone the server happens to run in. A submission made at
 * 00:30 in Osogbo would otherwise show as the previous day on a UTC host,
 * which is exactly the sort of quiet wrongness nobody notices until someone
 * is rung back a day late.
 *
 * Pure, with the clock injected. See format.test.ts.
 */

export const CLINIC_TIMEZONE = "Africa/Lagos";
const LOCALE = "en-NG";

/** "19 Nov 2026" */
export function formatDate(value: Date): string {
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: CLINIC_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(value);
}

/** "19 Nov 2026, 14:05" */
export function formatDateTime(value: Date): string {
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: CLINIC_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(value);
}

/** The calendar date in Lagos, as `yyyy-mm-dd`. */
function lagosDay(value: Date): string {
  // `en-CA` gives ISO-ordered parts, which is the simplest way to get a
  // timezone-correct calendar date without pulling in a date library.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: CLINIC_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * "Today", "Yesterday", "3 days ago", then a plain date.
 *
 * Counted in calendar days in Lagos, not in elapsed hours: something at 23:00
 * last night is "yesterday" at 07:00 this morning, which is how a person
 * would describe it, even though only eight hours have passed.
 */
export function relativeDay(value: Date, now: Date = new Date()): string {
  const then = lagosDay(value);
  const today = lagosDay(now);

  if (then === today) return "Today";

  // Compare at noon UTC to stay clear of any daylight-saving edge; Nigeria
  // has none, but the arithmetic should not depend on that.
  const diffDays = Math.round(
    (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${then}T12:00:00Z`)) /
      DAY_MS,
  );

  if (diffDays === 1) return "Yesterday";
  if (diffDays > 1 && diffDays < 7) return `${diffDays} days ago`;
  if (diffDays === -1) return "Tomorrow";
  if (diffDays < 0) return formatDate(value);

  return formatDate(value);
}

/**
 * E.164 back into the grouping Nigerians actually read.
 *
 * `+2348033941875` → `0803 394 1875`. Stored canonically, displayed locally:
 * staff are going to copy this onto a form or dial it.
 */
export function formatPhone(e164: string | null): string | null {
  if (!e164) return null;

  const match = /^\+234(\d{3})(\d{3})(\d{4})$/.exec(e164);
  if (!match) return e164;

  return `0${match[1]} ${match[2]} ${match[3]}`;
}

/** `tel:` target. Always the canonical form, never the pretty one. */
export function telHref(e164: string | null): string | null {
  return e164 ? `tel:${e164}` : null;
}
