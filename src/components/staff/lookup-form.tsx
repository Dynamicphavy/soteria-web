import { Search, X } from "lucide-react";
import Link from "next/link";
import {
  FOLLOW_UP_LABELS,
  FOLLOW_UP_STATUSES,
  SOURCE_LABELS,
  SUBMISSION_SOURCES,
} from "@/lib/db/search-terms";
import { isFiltered, type LookupParams } from "@/lib/staff/lookup";

/**
 * The search box and filters.
 *
 * A plain `GET` form, deliberately. The state lives in the URL, so the back
 * button works, a search can be bookmarked or sent to a colleague, and the
 * whole screen functions with JavaScript switched off or still loading —
 * which matters on a reception desk with a slow connection.
 */
export function LookupForm({ params }: { params: LookupParams }) {
  const selectClass =
    "rounded-lg border border-ink-300 bg-white px-3 py-2.5 text-sm text-ink-900 focus:border-brand-500 focus:outline-none";

  return (
    <form
      action="/staff/patients"
      method="get"
      className="rounded-card border border-ink-200 bg-white p-4 sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex-1">
          <label
            htmlFor="q"
            className="mb-1.5 block text-sm font-semibold text-ink-800"
          >
            Search by name, phone number or email
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-ink-400"
              aria-hidden
            />
            <input
              id="q"
              name="q"
              type="search"
              defaultValue={params.q ?? ""}
              placeholder="e.g. Okonkwo, 0803 394 1875, ada@…"
              aria-describedby="q-hint"
              className="w-full rounded-lg border border-ink-300 bg-white py-2.5 pr-4 pl-10 text-base text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none"
            />
          </div>
          <p id="q-hint" className="mt-1.5 text-xs text-ink-500">
            Partial matches are fine. Phone numbers match however they are
            written — <code>08033941875</code>, <code>0803 394 1875</code> and{" "}
            <code>+234 803 394 1875</code> all find the same person.
          </p>
        </div>

        <div className="flex flex-wrap items-start gap-3 sm:pt-[26px]">
          <div>
            <label htmlFor="source" className="sr-only">
              Filter by source
            </label>
            <select
              id="source"
              name="source"
              defaultValue={params.source ?? ""}
              className={selectClass}
            >
              <option value="">Any source</option>
              {SUBMISSION_SOURCES.map((source) => (
                <option key={source} value={source}>
                  {SOURCE_LABELS[source]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="status" className="sr-only">
              Filter by follow-up status
            </label>
            <select
              id="status"
              name="status"
              defaultValue={params.status ?? ""}
              className={selectClass}
            >
              <option value="">Any status</option>
              {FOLLOW_UP_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {FOLLOW_UP_LABELS[status]}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            className="rounded-lg bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-800"
          >
            Search
          </button>

          {isFiltered(params) ? (
            <Link
              href="/staff/patients"
              className="flex items-center gap-1.5 rounded-lg border border-ink-300 px-3 py-2.5 text-sm font-medium text-ink-700 transition-colors hover:border-ink-400 hover:bg-ink-50"
            >
              <X className="size-4" aria-hidden />
              Clear
            </Link>
          ) : null}
        </div>
      </div>
    </form>
  );
}
