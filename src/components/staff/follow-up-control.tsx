import { setStatus } from "@/lib/staff/record-actions";
import {
  FOLLOW_UP_LABELS,
  FOLLOW_UP_STATUSES,
  type FollowUpStatus,
} from "@/lib/db/search-terms";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/components/ui";

/**
 * The four follow-up states, as four submit buttons in one form.
 *
 * A plain form, so this works with JavaScript off — the clicked button's
 * value is what gets submitted, the page re-renders, and the new state is its
 * own confirmation.
 */
export function FollowUpControl({
  patientId,
  status,
  updatedAt,
  updatedBy,
}: {
  patientId: string;
  status: FollowUpStatus;
  updatedAt: Date | null;
  updatedBy: string | null;
}) {
  return (
    <section
      aria-labelledby="follow-up-heading"
      className="rounded-card border border-ink-200 bg-white p-5"
    >
      <h2 id="follow-up-heading" className="font-semibold text-ink-900">
        Follow-up
      </h2>

      <form action={setStatus} className="mt-4">
        <input type="hidden" name="patientId" value={patientId} />
        <div
          role="group"
          aria-label="Set follow-up status"
          className="flex flex-wrap gap-2"
        >
          {FOLLOW_UP_STATUSES.map((option) => {
            const current = option === status;
            return (
              <button
                key={option}
                type="submit"
                name="status"
                value={option}
                aria-pressed={current}
                className={cn(
                  "rounded-lg border px-3 py-2 text-sm font-semibold transition-colors",
                  current
                    ? "border-brand-700 bg-brand-700 text-white"
                    : "border-ink-300 text-ink-700 hover:border-ink-400 hover:bg-ink-50",
                )}
              >
                {FOLLOW_UP_LABELS[option]}
              </button>
            );
          })}
        </div>
      </form>

      {/* The follow-up row is created with the patient, so `updatedAt` is set
          from the start and says nothing on its own. What marks a real change
          is a member of staff having made one. */}
      <p className="mt-4 text-xs leading-relaxed text-ink-500">
        {updatedAt && updatedBy ? (
          <>
            Last changed {formatDateTime(updatedAt)} by {updatedBy}.
          </>
        ) : (
          "Not changed since this record was created."
        )}
      </p>
    </section>
  );
}
