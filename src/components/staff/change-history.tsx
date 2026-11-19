import { History } from "lucide-react";
import type { HistoryEntry } from "@/lib/db/record";
import { FOLLOW_UP_LABELS, SOURCE_LABELS } from "@/lib/db/search-terms";
import type { FollowUpStatus, SubmissionSource } from "@/lib/db/search-terms";
import { formatDateTime, relativeDay } from "@/lib/format";

/**
 * Turns an audit row into a sentence.
 *
 * The audit trail stores ids and the shape of a change, never text, so this
 * is where it becomes readable. Anything unrecognised falls through to its
 * raw action name rather than being hidden — a history with silent gaps is
 * worse than one with an odd line in it.
 */
function describe(entry: HistoryEntry): string {
  const detail = entry.detail;

  switch (entry.action) {
    case "submission.received": {
      const source = detail.source as SubmissionSource | undefined;
      return source
        ? `${SOURCE_LABELS[source]} form submitted through the website`
        : "Form submitted through the website";
    }
    case "patient.created":
      return "Record created from a website submission";
    case "patient.linked":
      return "A further submission was matched to this record";
    case "duplicate.raised":
      return "Flagged as a possible duplicate of another record";
    case "duplicate.dismissed":
      return "Reviewed and found to be a different person";
    case "duplicate.reopened":
      return "Put back on the list of possible duplicates";
    case "duplicate.merged":
      return "Merged with another record after review";
    case "patient.unmerged":
      return "Separated from a record it had been merged with";
    case "follow_up.changed": {
      const from = detail.from as FollowUpStatus | undefined;
      const to = detail.to as FollowUpStatus | undefined;
      return from && to
        ? `Follow-up changed from ${FOLLOW_UP_LABELS[from]} to ${FOLLOW_UP_LABELS[to]}`
        : "Follow-up status changed";
    }
    case "note.added":
      return "Note added";
    case "note.edited":
      return "Note edited";
    case "note.deleted":
      return "Note withdrawn";
    default:
      return entry.action;
  }
}

export function ChangeHistory({ history }: { history: HistoryEntry[] }) {
  return (
    <section
      aria-labelledby="history-heading"
      className="rounded-card border border-ink-200 bg-white p-5"
    >
      <h2
        id="history-heading"
        className="flex items-center gap-2 font-semibold text-ink-900"
      >
        <History className="size-5 text-brand-600" aria-hidden />
        Change history
      </h2>

      {history.length === 0 ? (
        <p className="mt-4 text-sm text-ink-500">Nothing recorded yet.</p>
      ) : (
        <ol className="mt-4 space-y-3">
          {history.map((entry) => (
            <li key={entry.id} className="flex gap-3 text-sm">
              <span
                className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand-400"
                aria-hidden
              />
              <div className="min-w-0">
                <p className="text-ink-800">{describe(entry)}</p>
                <p className="text-xs text-ink-500">
                  <time
                    dateTime={entry.occurredAt.toISOString()}
                    title={formatDateTime(entry.occurredAt)}
                  >
                    {relativeDay(entry.occurredAt)}
                  </time>
                  {" · "}
                  {/* No actor means the public did it — a form submission. */}
                  {entry.actorName ?? "Website"}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}

      <p className="mt-5 border-t border-ink-200 pt-4 text-xs leading-relaxed text-ink-500">
        Changes only. Every time this record is opened or searched for is also
        recorded against the member of staff who did it, but listing those here
        would bury the changes that matter.
      </p>
    </section>
  );
}
