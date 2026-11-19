import Link from "next/link";
import { AlertTriangle, Mail, Phone, Users } from "lucide-react";
import type { DuplicateCandidate, PatientSummary } from "@/lib/db/merge";
import {
  CANDIDATE_STATUS_LABELS,
  MATCH_REASON_LABELS,
} from "@/lib/staff/duplicate-policy";
import {
  dismissPairAction,
  reopenPairAction,
} from "@/lib/staff/duplicate-actions";
import {
  FOLLOW_UP_LABELS,
  SOURCE_LABELS,
  type FollowUpStatus,
} from "@/lib/db/search-terms";
import { formatDateTime, formatPhone, relativeDay, telHref } from "@/lib/format";
import { cn } from "@/components/ui";

const STATUS_STYLES: Record<FollowUpStatus, string> = {
  new: "border-brand-300 bg-brand-50 text-brand-800",
  in_progress: "border-amber-300 bg-amber-50 text-amber-900",
  contacted: "border-sky-300 bg-sky-50 text-sky-900",
  resolved: "border-emerald-300 bg-emerald-50 text-emerald-900",
};

/**
 * One side of a pair.
 *
 * Deliberately the same shape on both sides, down to the order of the lines,
 * because the whole job on this screen is spotting a difference between two
 * records — and a difference is only visible if everything else lines up.
 */
export function SideSummary({
  record,
  label,
  highlight,
}: {
  record: PatientSummary;
  /** "A"/"B" is meaningless to staff; this says what the column is. */
  label?: string;
  highlight?: boolean;
}) {
  const phone = formatPhone(record.phone);
  const tel = telHref(record.phone);

  return (
    <div
      className={cn(
        "rounded-card border p-4",
        highlight ? "border-brand-400 bg-brand-50" : "border-ink-200 bg-white",
      )}
    >
      {label ? (
        <p className="mb-2 text-xs font-semibold tracking-wide text-ink-500 uppercase">
          {label}
        </p>
      ) : null}

      <p className="font-semibold">
        <Link
          href={`/staff/patients/${record.id}`}
          className="text-brand-800 underline decoration-brand-300 underline-offset-2 hover:decoration-brand-700"
        >
          {record.displayName}
          <span className="sr-only"> — open this record</span>
        </Link>
      </p>

      <dl className="mt-3 space-y-1.5 text-sm">
        <div className="flex items-start gap-2">
          <dt className="sr-only">Phone</dt>
          <Phone className="mt-0.5 size-4 shrink-0 text-ink-400" aria-hidden />
          <dd className="min-w-0">
            {phone ? (
              tel ? (
                <a href={tel} className="hover:text-brand-700 hover:underline">
                  {phone}
                </a>
              ) : (
                phone
              )
            ) : (
              <span className="text-ink-400">No phone number</span>
            )}
          </dd>
        </div>

        <div className="flex items-start gap-2">
          <dt className="sr-only">Email</dt>
          <Mail className="mt-0.5 size-4 shrink-0 text-ink-400" aria-hidden />
          <dd className="min-w-0 break-all">
            {record.email ?? (
              <span className="text-ink-400">No email address</span>
            )}
          </dd>
        </div>
      </dl>

      <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-ink-500">
        {record.sources.map((source) => (
          <span
            key={source}
            className="rounded border border-ink-200 bg-ink-50 px-1.5 py-0.5 font-medium text-ink-600"
          >
            {SOURCE_LABELS[source]}
          </span>
        ))}
        <span>
          {record.submissionCount}{" "}
          {record.submissionCount === 1 ? "submission" : "submissions"}
        </span>
        {record.noteCount > 0 ? (
          <span>
            · {record.noteCount} {record.noteCount === 1 ? "note" : "notes"}
          </span>
        ) : null}
      </p>

      <p className="mt-2 text-xs text-ink-500">
        First seen {formatDateTime(record.firstSeenAt)}
        <br />
        Last contact {relativeDay(record.lastSubmissionAt)}
      </p>

      <p className="mt-3">
        <span
          className={cn(
            "inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold",
            STATUS_STYLES[record.status],
          )}
        >
          {FOLLOW_UP_LABELS[record.status]}
        </span>
      </p>

      {record.mergedIntoId ? (
        <p className="mt-3 text-xs font-medium text-ink-600">
          This record has been merged into{" "}
          <Link
            href={`/staff/patients/${record.mergedIntoId}`}
            className="underline"
          >
            another one
          </Link>
          .
        </p>
      ) : null}
    </div>
  );
}

/** "Flagged 3 days ago — the same email address" and the review state. */
export function CandidateMeta({ candidate }: { candidate: DuplicateCandidate }) {
  return (
    <p className="text-sm text-ink-600">
      Both records have {MATCH_REASON_LABELS[candidate.reason]}. Flagged{" "}
      {relativeDay(candidate.createdAt)}.
      {candidate.status !== "open" ? (
        <>
          {" "}
          <span className="font-medium text-ink-800">
            {CANDIDATE_STATUS_LABELS[candidate.status]}
          </span>
          {candidate.reviewedAt ? (
            <>
              {" "}
              {formatDateTime(candidate.reviewedAt)}
              {candidate.reviewedByName ? ` by ${candidate.reviewedByName}` : ""}
            </>
          ) : null}
          .
        </>
      ) : null}
    </p>
  );
}

/**
 * One pair in the queue.
 *
 * Dismissing is a form rather than a link, because it changes something —
 * and a plain form, so it works without JavaScript. Merging is not offered
 * here: it goes through the comparison screen, where there is room to show
 * what is actually being combined.
 */
export function CandidateCard({
  candidate,
}: {
  candidate: DuplicateCandidate;
}) {
  const open = candidate.status === "open";

  return (
    <li className="rounded-card border border-ink-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="flex items-center gap-2 font-semibold text-ink-900">
          {open ? (
            <AlertTriangle className="size-5 shrink-0 text-amber-600" aria-hidden />
          ) : (
            <Users className="size-5 shrink-0 text-ink-400" aria-hidden />
          )}
          {candidate.a.displayName}
          <span className="font-normal text-ink-500">and</span>
          {candidate.b.displayName}
        </h3>
      </div>

      <div className="mt-2">
        <CandidateMeta candidate={candidate} />
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <SideSummary record={candidate.a} />
        <SideSummary record={candidate.b} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {open ? (
          <>
            <Link
              href={`/staff/duplicates/${candidate.id}`}
              className="rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800"
            >
              Compare these records
            </Link>
            <form action={dismissPairAction}>
              <input type="hidden" name="candidateId" value={candidate.id} />
              <button
                type="submit"
                className="rounded-lg border border-ink-300 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:border-ink-400 hover:bg-ink-50"
              >
                Not the same person
              </button>
            </form>
          </>
        ) : candidate.status === "dismissed" ? (
          <form action={reopenPairAction}>
            <input type="hidden" name="candidateId" value={candidate.id} />
            <button
              type="submit"
              className="rounded-lg border border-ink-300 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:border-ink-400 hover:bg-ink-50"
            >
              Put back on the list
            </button>
          </form>
        ) : (
          <Link
            href={`/staff/duplicates/${candidate.id}`}
            className="text-sm font-semibold text-brand-700 hover:underline"
          >
            See what was decided
          </Link>
        )}
      </div>
    </li>
  );
}
