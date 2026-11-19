/**
 * The staff lookup, with the authorisation and the audit entry attached.
 *
 * `searchPatients()` in `src/lib/db/patients.ts` is the query and knows
 * nothing about who is asking. This is the layer that does: it takes a
 * session, records that a search happened, and is the only thing the portal's
 * pages call.
 */

import { getDb } from "../db/client";
import { recordAudit } from "../db/audit";
import {
  DEFAULT_PAGE_SIZE,
  searchPatients,
  type SearchPage,
} from "../db/patients";
import {
  parseSource,
  parseStatus,
  type FollowUpStatus,
  type SubmissionSource,
} from "../db/search-terms";
import type { StaffSession } from "../auth/store";

export type LookupParams = {
  q?: string;
  source?: SubmissionSource;
  status?: FollowUpStatus;
  page: number;
};

/**
 * Turns a URL's query string into lookup parameters.
 *
 * The filters are narrowed against their allowed values rather than trusted,
 * and the page number is clamped to something sane — a hand-edited
 * `?page=-1` or `?page=1e9` should be boring, not interesting.
 */
export function parseLookupParams(
  searchParams: Record<string, string | string[] | undefined>,
): LookupParams {
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;

  const rawPage = Number(first(searchParams.page));
  const page =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.min(Math.trunc(rawPage), 10_000) : 1;

  return {
    q: first(searchParams.q)?.trim() || undefined,
    source: parseSource(first(searchParams.source)),
    status: parseStatus(first(searchParams.status)),
    page,
  };
}

/** True when the lookup is filtered at all, as opposed to just browsing. */
export function isFiltered(params: LookupParams): boolean {
  return Boolean(params.q || params.source || params.status);
}

export async function lookupPatients(
  session: StaffSession,
  params: LookupParams,
): Promise<SearchPage> {
  const db = await getDb();

  const page = await searchPatients(
    {
      query: params.q,
      source: params.source,
      status: params.status,
      page: params.page,
      pageSize: DEFAULT_PAGE_SIZE,
    },
    db,
  );

  // Note what is NOT recorded: the search term itself. Staff search by
  // patient name, so the query string is patient data, and the audit trail is
  // the one table that must never hold any. What matters for accountability
  // is that this person looked, when, and how much they saw.
  await recordAudit(db, {
    action: "patient.searched",
    actorUserId: session.user.id,
    detail: {
      filtered: isFiltered(params),
      bySource: params.source ?? null,
      byStatus: params.status ?? null,
      pageNumber: page.page,
      resultsShown: page.results.length,
      totalMatches: page.total,
    },
  });

  return page;
}

/**
 * Builds a lookup URL, keeping the current filters and changing one thing.
 *
 * Used for pagination and for the filter chips, so neither loses what the
 * other set.
 */
export function lookupHref(
  params: LookupParams,
  changes: Partial<LookupParams> & { page?: number | null } = {},
): string {
  const merged = { ...params, ...changes };
  const query = new URLSearchParams();

  if (merged.q) query.set("q", merged.q);
  if (merged.source) query.set("source", merged.source);
  if (merged.status) query.set("status", merged.status);
  if (merged.page && merged.page > 1) query.set("page", String(merged.page));

  const search = query.toString();
  return search ? `/staff/patients?${search}` : "/staff/patients";
}
