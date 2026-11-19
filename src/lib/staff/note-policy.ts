/**
 * What makes a usable staff note.
 *
 * In its own file, with no imports, because the notes panel is a client
 * component: pulling this from `src/lib/db/record.ts` would drag the database
 * driver into the browser bundle and fail the build — the same trap as the
 * password policy.
 */

export const MAX_NOTE_LENGTH = 4000;

/** A message when a note body is unusable, or null when it is fine. */
export function noteProblem(body: string): string | null {
  const trimmed = body.trim();

  if (trimmed.length === 0) {
    return "A note needs something in it.";
  }
  if (trimmed.length > MAX_NOTE_LENGTH) {
    return (
      `Keep a note under ${MAX_NOTE_LENGTH.toLocaleString("en-NG")} characters. ` +
      "Longer than that belongs in the patient's clinical record, not here."
    );
  }
  return null;
}
