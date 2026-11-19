import Link from "next/link";
import { AlertTriangle, Mail, Phone, SearchX, Users } from "lucide-react";
import type { PatientSearchResult } from "@/lib/db/patients";
import {
  FOLLOW_UP_LABELS,
  SOURCE_LABELS,
  type FollowUpStatus,
} from "@/lib/db/search-terms";
import { formatDateTime, formatPhone, relativeDay, telHref } from "@/lib/format";
import { isFiltered, lookupHref, type LookupParams } from "@/lib/staff/lookup";
import { cn } from "@/components/ui";

const STATUS_STYLES: Record<FollowUpStatus, string> = {
  new: "border-brand-300 bg-brand-50 text-brand-800",
  in_progress: "border-amber-300 bg-amber-50 text-amber-900",
  contacted: "border-sky-300 bg-sky-50 text-sky-900",
  resolved: "border-emerald-300 bg-emerald-50 text-emerald-900",
};

function StatusChip({ status }: { status: FollowUpStatus }) {
  return (
    <span
      className={cn(
        "inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        STATUS_STYLES[status],
      )}
    >
      {FOLLOW_UP_LABELS[status]}
    </span>
  );
}

/**
 * One person.
 *
 * Shows enough to act on without opening anything: a reception desk's job is
 * usually to ring somebody back, so the number is right there and tappable.
 */
function ResultRow({ result }: { result: PatientSearchResult }) {
  const phone = formatPhone(result.phone);
  const tel = telHref(result.phone);

  return (
    <li className="px-4 py-4 transition-colors hover:bg-ink-50 sm:px-5">
      <div className="grid gap-x-6 gap-y-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.3fr)_auto_auto]">
        {/* Name and sources */}
        <div className="min-w-0">
          <p className="font-semibold">
            <Link
              href={`/staff/patients/${result.id}`}
              className="text-brand-800 underline decoration-brand-300 underline-offset-2 hover:decoration-brand-700"
            >
              {result.displayName}
              <span className="sr-only"> — open record</span>
            </Link>
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-500">
            {result.sources.map((source) => (
              <span
                key={source}
                className="rounded border border-ink-200 bg-ink-50 px-1.5 py-0.5 font-medium text-ink-600"
              >
                {SOURCE_LABELS[source]}
              </span>
            ))}
            <span>
              {result.submissionCount}{" "}
              {result.submissionCount === 1 ? "submission" : "submissions"}
            </span>
          </p>
        </div>

        {/* Contact */}
        <div className="min-w-0 text-sm">
          {phone ? (
            <p className="flex items-center gap-2">
              <Phone className="size-4 shrink-0 text-ink-400" aria-hidden />
              <span className="sr-only">Phone: </span>
              {tel ? (
                <a
                  href={tel}
                  className="text-ink-700 hover:text-brand-700 hover:underline"
                >
                  {phone}
                </a>
              ) : (
                <span className="text-ink-700">{phone}</span>
              )}
            </p>
          ) : null}

          {result.email ? (
            <p className="mt-1 flex items-center gap-2">
              <Mail className="size-4 shrink-0 text-ink-400" aria-hidden />
              <span className="sr-only">Email: </span>
              <a
                href={`mailto:${result.email}`}
                className="truncate text-ink-700 hover:text-brand-700 hover:underline"
              >
                {result.email}
              </a>
            </p>
          ) : null}

          {!phone && !result.email ? (
            <p className="text-ink-400">No contact details given</p>
          ) : null}
        </div>

        {/* Latest submission */}
        <div className="text-sm whitespace-nowrap">
          <span className="sr-only">Latest submission: </span>
          <time
            dateTime={result.lastSubmissionAt.toISOString()}
            title={formatDateTime(result.lastSubmissionAt)}
            className="text-ink-600"
          >
            {relativeDay(result.lastSubmissionAt)}
          </time>
        </div>

        {/* Status */}
        <div className="flex items-start gap-2">
          <span className="sr-only">Follow-up status: </span>
          <StatusChip status={result.status} />
          {result.openDuplicates > 0 ? (
            <span
              className="flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-amber-900"
              title="This record may be a duplicate of another. Staff review is needed; nothing has been merged."
            >
              <AlertTriangle className="size-3.5" aria-hidden />
              {result.openDuplicates === 1
                ? "Possible duplicate"
                : `${result.openDuplicates} possible duplicates`}
            </span>
          ) : null}
        </div>
      </div>
    </li>
  );
}

function Empty({ params }: { params: LookupParams }) {
  const filtered = isFiltered(params);

  return (
    <div className="px-6 py-16 text-center">
      {filtered ? (
        <>
          <SearchX
            className="mx-auto size-10 text-ink-300"
            strokeWidth={1.5}
            aria-hidden
          />
          <h2 className="mt-4 font-semibold text-ink-900">No one matches that</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-600">
            {params.q ? (
              <>
                Nothing found for{" "}
                <strong className="font-semibold text-ink-800">
                  “{params.q}”
                </strong>
                {params.source || params.status
                  ? " with those filters"
                  : null}
                . Try fewer characters, or search by phone number instead —
                people spell their names differently each time they fill in a
                form.
              </>
            ) : (
              "No registrations match those filters."
            )}
          </p>
          <Link
            href="/staff/patients"
            className="mt-6 inline-block rounded-lg border border-ink-300 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50"
          >
            Clear the search
          </Link>
        </>
      ) : (
        <>
          <Users
            className="mx-auto size-10 text-ink-300"
            strokeWidth={1.5}
            aria-hidden
          />
          <h2 className="mt-4 font-semibold text-ink-900">
            No registrations yet
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-600">
            People who book a scan or send a message through the website will
            appear here. Nothing arrives until the new site is live.
          </p>
        </>
      )}
    </div>
  );
}

function Pagination({
  params,
  page,
  pageCount,
}: {
  params: LookupParams;
  page: number;
  pageCount: number;
}) {
  if (pageCount <= 1) return null;

  // A window around the current page, so a thousand registrations do not
  // produce a thousand links.
  const from = Math.max(1, page - 2);
  const to = Math.min(pageCount, page + 2);
  const numbers = Array.from({ length: to - from + 1 }, (_, i) => from + i);

  const linkClass =
    "rounded-lg border border-ink-300 px-3 py-2 text-sm font-medium text-ink-700 hover:border-ink-400 hover:bg-ink-50";

  return (
    <nav
      aria-label="Search result pages"
      className="flex flex-wrap items-center justify-center gap-2 border-t border-ink-200 px-4 py-4"
    >
      {page > 1 ? (
        <Link href={lookupHref(params, { page: page - 1 })} className={linkClass} rel="prev">
          Previous
        </Link>
      ) : (
        <span className={cn(linkClass, "opacity-40")} aria-hidden>
          Previous
        </span>
      )}

      {from > 1 ? <span className="px-1 text-ink-400">…</span> : null}

      {numbers.map((number) =>
        number === page ? (
          <span
            key={number}
            aria-current="page"
            className="rounded-lg bg-brand-700 px-3 py-2 text-sm font-semibold text-white"
          >
            {number}
          </span>
        ) : (
          <Link
            key={number}
            href={lookupHref(params, { page: number })}
            className={linkClass}
          >
            {number}
          </Link>
        ),
      )}

      {to < pageCount ? <span className="px-1 text-ink-400">…</span> : null}

      {page < pageCount ? (
        <Link href={lookupHref(params, { page: page + 1 })} className={linkClass} rel="next">
          Next
        </Link>
      ) : (
        <span className={cn(linkClass, "opacity-40")} aria-hidden>
          Next
        </span>
      )}
    </nav>
  );
}

export function LookupResults({
  params,
  results,
  total,
  page,
  pageCount,
  pageSize,
}: {
  params: LookupParams;
  results: PatientSearchResult[];
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
}) {
  if (results.length === 0) {
    return (
      <div className="mt-6 rounded-card border border-ink-200 bg-white">
        <Empty params={params} />
      </div>
    );
  }

  const firstOnPage = (page - 1) * pageSize + 1;
  const lastOnPage = firstOnPage + results.length - 1;

  return (
    <div className="mt-6">
      <p role="status" className="mb-3 text-sm text-ink-600">
        {total === 1
          ? "1 person"
          : `${total} people`}
        {total > results.length
          ? ` · showing ${firstOnPage}–${lastOnPage}`
          : null}
      </p>

      <div className="overflow-hidden rounded-card border border-ink-200 bg-white">
        {/* Column headings, for wide screens only. Each row repeats these as
            visually-hidden labels, so a screen reader is not relying on them. */}
        <div
          aria-hidden
          className="hidden border-b border-ink-200 bg-ink-50 px-5 py-2.5 text-xs font-semibold tracking-wide text-ink-500 uppercase md:grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.3fr)_auto_auto] md:gap-x-6"
        >
          <span>Name</span>
          <span>Contact</span>
          <span>Last contact</span>
          <span>Follow-up</span>
        </div>

        <ul className="divide-y divide-ink-100">
          {results.map((result) => (
            <ResultRow key={result.id} result={result} />
          ))}
        </ul>

        <Pagination params={params} page={page} pageCount={pageCount} />
      </div>
    </div>
  );
}
