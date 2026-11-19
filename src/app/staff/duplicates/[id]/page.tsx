import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CircleAlert, Info } from "lucide-react";
import { requireStaff } from "@/lib/auth/guards";
import { canMerge, compareCandidate } from "@/lib/staff/duplicates";
import {
  dismissPairAction,
  mergePairAction,
  type ReviewProblem,
} from "@/lib/staff/duplicate-actions";
import { suggestSurvivor } from "@/lib/staff/duplicate-policy";
import { StaffHeader } from "@/components/staff/chrome";
import {
  CandidateMeta,
  SideSummary,
} from "@/components/staff/candidate-pair";
import { SubmissionHistory } from "@/components/staff/submission-history";

// No name in the title, here as everywhere else in the portal.
export const metadata: Metadata = {
  title: "Compare records",
  robots: { index: false, follow: false },
};

type Search = Record<string, string | string[] | undefined>;

const PROBLEMS: Record<ReviewProblem, string> = {
  confirm:
    "Nothing was merged. Tick the confirmation box to say you have checked both records.",
  state: "Somebody else reviewed this pair first. This is where it now stands.",
  unknown: "That pair of records no longer exists.",
  forbidden:
    "Only an administrator can merge two records. Nothing has been changed.",
  merged:
    "One of these two records has since been merged into another one, so this pair cannot be put back on the list.",
};

export default async function CompareCandidatePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  const { id } = await params;
  const session = await requireStaff(`/staff/duplicates/${id}`);

  // Audited inside: a view against each of the two records.
  const comparison = await compareCandidate(session, id);
  if (!comparison) notFound();

  const { candidate, a, b } = comparison;
  const raw = await searchParams;
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  const problem = PROBLEMS[(first(raw.problem) ?? "") as ReviewProblem];

  const suggested = suggestSurvivor(candidate.a, candidate.b);
  const mayMerge = canMerge(session);
  const open = candidate.status === "open";

  return (
    <>
      <StaffHeader user={session.user} current="duplicates" />

      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <Link
          href="/staff/duplicates"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Back to possible duplicates
        </Link>

        <h1 className="mt-5 text-2xl font-semibold text-ink-900">
          {candidate.a.displayName}{" "}
          <span className="font-normal text-ink-500">and</span>{" "}
          {candidate.b.displayName}
        </h1>
        <div className="mt-1.5">
          <CandidateMeta candidate={candidate} />
        </div>

        {problem ? (
          <div
            role="alert"
            className="mt-5 flex items-start gap-3 rounded-card border border-amber-300 bg-amber-50 p-4 text-amber-900"
          >
            <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
            <p className="text-sm leading-relaxed">{problem}</p>
          </div>
        ) : null}

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <SideSummary record={candidate.a} label="Record one" />
          <SideSummary record={candidate.b} label="Record two" />
        </div>

        {/* What each of them actually sent. This is the evidence; the summary
            above is only the derived identity. */}
        <div className="mt-8 grid gap-8 md:grid-cols-2">
          <SubmissionHistory
            submissions={a.submissions}
            headingId="submissions-a"
            title={`${candidate.a.displayName} — submissions`}
          />
          <SubmissionHistory
            submissions={b.submissions}
            headingId="submissions-b"
            title={`${candidate.b.displayName} — submissions`}
          />
        </div>

        {open ? (
          <section
            aria-labelledby="decide-heading"
            className="mt-10 rounded-card border border-ink-200 bg-white p-5 sm:p-6"
          >
            <h2 id="decide-heading" className="text-lg font-semibold text-ink-900">
              Are these the same person?
            </h2>

            <div className="mt-4 flex flex-wrap gap-3">
              <form action={dismissPairAction}>
                <input type="hidden" name="candidateId" value={candidate.id} />
                <button
                  type="submit"
                  className="rounded-lg border border-ink-300 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:border-ink-400 hover:bg-ink-50"
                >
                  No — two different people
                </button>
              </form>
            </div>
            <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-500">
              Nothing changes on either record. The pair stops appearing here,
              and is not raised again — though you can put it back on the list
              afterwards.
            </p>

            {mayMerge ? (
              <form action={mergePairAction} className="mt-8 border-t border-ink-200 pt-6">
                <input type="hidden" name="candidateId" value={candidate.id} />

                <fieldset>
                  <legend className="font-semibold text-ink-900">
                    Yes — merge them, keeping this record
                  </legend>
                  <p className="mt-1 mb-3 text-sm text-ink-600">
                    The record you keep is the one staff will find from now on.
                    The other one stops appearing in the lookup, and its
                    submissions, notes and history move onto the one you keep.
                  </p>

                  <div className="space-y-2">
                    {[candidate.a, candidate.b].map((side) => (
                      <label
                        key={side.id}
                        className="flex cursor-pointer items-start gap-3 rounded-lg border border-ink-200 p-3 hover:bg-ink-50 has-checked:border-brand-500 has-checked:bg-brand-50"
                      >
                        <input
                          type="radio"
                          name="survivorId"
                          value={side.id}
                          defaultChecked={side.id === suggested.id}
                          required
                          className="mt-1 size-4 accent-brand-700"
                        />
                        <span className="min-w-0">
                          <span className="block font-semibold text-ink-900">
                            {side.displayName}
                          </span>
                          <span className="block text-xs text-ink-600">
                            {side.submissionCount}{" "}
                            {side.submissionCount === 1
                              ? "submission"
                              : "submissions"}
                            {side.noteCount > 0
                              ? `, ${side.noteCount} ${side.noteCount === 1 ? "note" : "notes"}`
                              : ""}
                            {side.id === suggested.id ? " · suggested" : ""}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                <div className="mt-5 flex items-start gap-3 rounded-lg border border-ink-200 bg-ink-50 p-3 text-sm">
                  <Info className="mt-0.5 size-4 shrink-0 text-ink-500" aria-hidden />
                  <div className="leading-relaxed text-ink-700">
                    <p className="font-medium text-ink-900">What a merge does not do</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5">
                      <li>
                        Nothing is deleted. Every submission keeps its original
                        wording, time and source, and an administrator can
                        separate the two records again.
                      </li>
                      <li>
                        If the record you keep has no phone number or email
                        address of its own, it takes the other one’s. Separating
                        them later does not take that back.
                      </li>
                    </ul>
                  </div>
                </div>

                <label className="mt-5 flex cursor-pointer items-start gap-3 text-sm">
                  <input
                    type="checkbox"
                    name="confirm"
                    value="yes"
                    required
                    className="mt-0.5 size-4 accent-brand-700"
                  />
                  <span className="text-ink-800">
                    I have read both records and I am satisfied these are the
                    same person.
                  </span>
                </label>

                <button
                  type="submit"
                  className="mt-5 rounded-lg bg-brand-700 px-5 py-3 font-semibold text-white hover:bg-brand-800"
                >
                  Merge these records
                </button>
              </form>
            ) : (
              <p className="mt-8 max-w-2xl border-t border-ink-200 pt-6 text-sm leading-relaxed text-ink-600">
                If these are the same person, an administrator needs to merge
                them — it changes what everyone sees when they look this person
                up. Leave the pair here and ask one to review it.
              </p>
            )}
          </section>
        ) : (
          <section className="mt-10 rounded-card border border-ink-200 bg-white p-5 sm:p-6">
            <h2 className="text-lg font-semibold text-ink-900">
              Already reviewed
            </h2>
            <div className="mt-1.5">
              <CandidateMeta candidate={candidate} />
            </div>
            {candidate.status === "merged" ? (
              <p className="mt-3 text-sm leading-relaxed text-ink-600">
                One of these records now holds both histories. Open it to see
                everything, or to separate them again.
              </p>
            ) : null}
            {candidate.status === "superseded" ? (
              <p className="mt-3 text-sm leading-relaxed text-ink-600">
                One of these records was merged into a third one, so this pair
                could no longer be answered as it stood. The question was
                re-raised against the surviving record.
              </p>
            ) : null}
          </section>
        )}
      </main>
    </>
  );
}
