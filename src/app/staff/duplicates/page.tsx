import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, CircleAlert, ShieldCheck } from "lucide-react";
import { requireStaff } from "@/lib/auth/guards";
import {
  canMerge,
  parseReviewParams,
  reviewHref,
  reviewQueue,
} from "@/lib/staff/duplicates";
import {
  CANDIDATE_STATUSES,
  CANDIDATE_STATUS_LABELS,
} from "@/lib/staff/duplicate-policy";
import type { ReviewProblem } from "@/lib/staff/duplicate-actions";
import { StaffHeader, StaffPageHeading } from "@/components/staff/chrome";
import { CandidateCard } from "@/components/staff/candidate-pair";
import { cn } from "@/components/ui";

export const metadata: Metadata = {
  title: "Possible duplicates",
  robots: { index: false, follow: false },
};

type Search = Record<string, string | string[] | undefined>;

const NOTICES: Record<string, string> = {
  dismissed:
    "Marked as two different people. Neither record has changed, and this pair will not be raised again — unless you put it back on the list.",
  reopened: "Back on the list, awaiting review.",
};

const PROBLEMS: Record<ReviewProblem, string> = {
  state:
    "Somebody else reviewed that pair first. What you are looking at now is where it stands.",
  unknown: "That pair of records no longer exists.",
  confirm: "Nothing was merged — the confirmation was not ticked.",
  forbidden: "Only an administrator can merge two records.",
  merged:
    "One of those two records has since been merged into another, so that pair cannot go back on the list. Look at the surviving record’s own pair instead.",
};

// The four review states, plus "everything".
const TABS = [
  { status: undefined, label: "Everything" },
  ...CANDIDATE_STATUSES.filter((s) => s !== "superseded").map((status) => ({
    status,
    label: CANDIDATE_STATUS_LABELS[status],
  })),
] as const;

export default async function DuplicatesPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const session = await requireStaff("/staff/duplicates");

  const raw = await searchParams;
  const params = parseReviewParams(raw);
  const page = await reviewQueue(session, params);

  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  const notice = NOTICES[first(raw.notice) ?? ""];
  const problem = PROBLEMS[(first(raw.problem) ?? "") as ReviewProblem];

  return (
    <>
      <StaffHeader user={session.user} current="duplicates" />

      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {notice ? (
          <div
            role="status"
            className="mb-6 flex items-start gap-3 rounded-card border border-emerald-300 bg-emerald-50 p-4 text-emerald-900"
          >
            <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden />
            <p className="text-sm leading-relaxed">{notice}</p>
          </div>
        ) : null}

        {problem ? (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-card border border-amber-300 bg-amber-50 p-4 text-amber-900"
          >
            <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
            <p className="text-sm leading-relaxed">{problem}</p>
          </div>
        ) : null}

        <StaffPageHeading
          title="Possible duplicates"
          lead="Pairs of records that may be the same person. Nothing is ever merged automatically."
        />

        {/* Plain links, so the filter lives in the URL and can be shared. */}
        <nav aria-label="Filter by review state" className="mb-6">
          <ul className="flex flex-wrap gap-2">
            {TABS.map((tab) => {
              const active = params.status === tab.status;
              return (
                <li key={tab.label}>
                  <Link
                    href={reviewHref(params, { status: tab.status, page: null })}
                    aria-current={active ? "true" : undefined}
                    className={cn(
                      "inline-block rounded-lg border px-3 py-2 text-sm font-semibold transition-colors",
                      active
                        ? "border-brand-700 bg-brand-700 text-white"
                        : "border-ink-300 text-ink-700 hover:border-ink-400 hover:bg-ink-50",
                    )}
                  >
                    {tab.label}
                    {tab.status === "open" && page.openCount > 0 ? (
                      <span className={cn("ml-1.5", active ? "text-white" : "text-ink-500")}>
                        ({page.openCount})
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {page.candidates.length === 0 ? (
          <div className="rounded-card border border-ink-200 bg-white p-10 text-center">
            <ShieldCheck className="mx-auto size-8 text-ink-300" strokeWidth={1.5} aria-hidden />
            <p className="mt-4 font-semibold text-ink-900">
              {params.status === "open" || params.status === undefined
                ? "Nothing waiting to be reviewed"
                : `No pairs in “${CANDIDATE_STATUS_LABELS[params.status]}”`}
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-600">
              A pair appears here when a new booking or message arrives with a
              phone number or email address that already belongs to somebody
              else on file.
            </p>
          </div>
        ) : (
          <>
            <p className="mb-3 text-sm text-ink-600">
              {page.total} {page.total === 1 ? "pair" : "pairs"}
              {params.status
                ? ` · ${CANDIDATE_STATUS_LABELS[params.status].toLowerCase()}`
                : ""}
            </p>
            <ul className="space-y-4">
              {page.candidates.map((candidate) => (
                <CandidateCard key={candidate.id} candidate={candidate} />
              ))}
            </ul>
          </>
        )}

        {page.pageCount > 1 ? (
          <nav
            aria-label="Pages"
            className="mt-6 flex items-center justify-between gap-4 text-sm"
          >
            {page.page > 1 ? (
              <Link
                href={reviewHref(params, { page: page.page - 1 })}
                className="font-semibold text-brand-700 hover:underline"
              >
                ← Previous
              </Link>
            ) : (
              <span />
            )}
            <span className="text-ink-600">
              Page {page.page} of {page.pageCount}
            </span>
            {page.page < page.pageCount ? (
              <Link
                href={reviewHref(params, { page: page.page + 1 })}
                className="font-semibold text-brand-700 hover:underline"
              >
                Next →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}

        <p className="mt-8 max-w-2xl text-xs leading-relaxed text-ink-500">
          {canMerge(session)
            ? "Merging combines two records into one for everybody. It can be undone — nothing is deleted — but check both records first."
            : "Anyone can mark a pair as two different people. Merging them is an administrator’s decision."}{" "}
          Opening this list is recorded against your account, as every search is.
        </p>
      </main>
    </>
  );
}
