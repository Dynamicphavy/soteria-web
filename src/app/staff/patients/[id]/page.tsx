import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CircleAlert,
  Mail,
  Phone,
  Users,
} from "lucide-react";
import { requireStaff } from "@/lib/auth/guards";
import { canEditNote, viewPatientRecord } from "@/lib/staff/record";
import { canMerge } from "@/lib/staff/duplicates";
import {
  separateMergedAction,
  type ReviewProblem,
} from "@/lib/staff/duplicate-actions";
import { formatDateTime, formatPhone, relativeDay, telHref } from "@/lib/format";
import { StaffHeader } from "@/components/staff/chrome";
import { FollowUpControl } from "@/components/staff/follow-up-control";
import { NotesPanel, type NoteView } from "@/components/staff/notes";
import { SubmissionHistory } from "@/components/staff/submission-history";
import { ChangeHistory } from "@/components/staff/change-history";

// A patient's name must never reach a browser tab, a bookmark or somebody's
// shoulder-surfed screen through the title bar.
export const metadata: Metadata = {
  title: "Patient record",
  robots: { index: false, follow: false },
};

type Search = Record<string, string | string[] | undefined>;

const NOTICES: Record<string, string> = {
  merged:
    "Merged. This record now holds both sets of submissions, notes and history. Nothing was deleted — an administrator can separate the two again.",
  separated:
    "Separated. This record is back in the lookup on its own, and the pair is listed as a possible duplicate again.",
  "merged-elsewhere":
    "The record you asked for has been merged into this one, so this is where that person’s history now lives.",
};

const PROBLEMS: Record<ReviewProblem, string> = {
  state: "That record is not merged into another one, so there was nothing to separate.",
  unknown: "That record no longer exists.",
  confirm: "Nothing was changed.",
  forbidden:
    "Only an administrator can separate two merged records. Nothing has been changed.",
  merged: "That pair involves a record that has been merged into another one.",
};

export default async function PatientRecordPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  const { id } = await params;
  const session = await requireStaff(`/staff/patients/${id}`);

  // Audited inside: who opened this record, and when.
  const record = await viewPatientRecord(session, id);
  if (!record) notFound();

  // This record has been merged into another one. The id is still a valid way
  // to reach the person — an old link, a bookmark, a note on a pad — so send
  // them where the history now is rather than showing half of it.
  if (record.mergedIntoId) {
    redirect(`/staff/patients/${record.mergedIntoId}?notice=merged-elsewhere`);
  }

  const raw = await searchParams;
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  const notice = NOTICES[first(raw.notice) ?? ""];
  const problem = PROBLEMS[(first(raw.problem) ?? "") as ReviewProblem];

  const phone = formatPhone(record.phone);
  const tel = telHref(record.phone);

  const notes: NoteView[] = record.notes.map((note) => ({
    id: note.id,
    body: note.body,
    authorName: note.authorName,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    edited: note.edited,
    // Decided on the server. The client component is told yes or no; it never
    // works it out, and the actions re-check it anyway.
    canEdit: canEditNote(session, note),
  }));

  return (
    <>
      <StaffHeader user={session.user} current="patients" />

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

        <Link
          href="/staff/patients"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Back to the lookup
        </Link>

        {/* Identity */}
        <div className="mt-5">
          <h1 className="text-2xl font-semibold text-ink-900">
            {record.displayName}
          </h1>
          <p className="mt-1 text-sm text-ink-500">
            First seen {formatDateTime(record.firstSeenAt)} · last contact{" "}
            {relativeDay(record.lastSubmissionAt)}
          </p>

          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
            {phone ? (
              <p className="flex items-center gap-2 text-ink-800">
                <Phone className="size-4 shrink-0 text-ink-400" aria-hidden />
                {tel ? (
                  <a href={tel} className="font-medium hover:text-brand-700 hover:underline">
                    {phone}
                  </a>
                ) : (
                  <span className="font-medium">{phone}</span>
                )}
              </p>
            ) : null}

            {record.email ? (
              <p className="flex items-center gap-2 text-ink-800">
                <Mail className="size-4 shrink-0 text-ink-400" aria-hidden />
                <a
                  href={`mailto:${record.email}`}
                  className="font-medium break-all hover:text-brand-700 hover:underline"
                >
                  {record.email}
                </a>
              </p>
            ) : null}

            {!phone && !record.email ? (
              <p className="text-ink-500">
                No usable contact details on this record.
              </p>
            ) : null}
          </div>

          <p className="mt-4 max-w-2xl text-xs leading-relaxed text-ink-500">
            The name and contact details above are this record’s current best
            reading, taken from the most recent submission. What each person
            actually typed is kept on the submissions below, unchanged — so
            where the two differ, the submissions are the ones to trust.
          </p>
        </div>

        {/* Records merged into this one */}
        {record.mergedFrom.length > 0 ? (
          <section
            aria-labelledby="merged-heading"
            className="mt-6 rounded-card border border-ink-300 bg-white p-5"
          >
            <h2
              id="merged-heading"
              className="flex items-center gap-2 font-semibold text-ink-900"
            >
              <Users className="size-5 shrink-0 text-ink-500" aria-hidden />
              {record.mergedFrom.length === 1
                ? "Another record was merged into this one"
                : `${record.mergedFrom.length} other records were merged into this one`}
            </h2>

            <ul className="mt-3 space-y-3 text-sm">
              {record.mergedFrom.map((absorbed) => (
                <li
                  key={absorbed.id}
                  className="flex flex-wrap items-center justify-between gap-3"
                >
                  <span className="text-ink-700">
                    <span className="font-medium text-ink-900">
                      {absorbed.displayName}
                    </span>
                    {" — merged "}
                    {formatDateTime(absorbed.mergedAt)}
                    {absorbed.mergedByName ? ` by ${absorbed.mergedByName}` : ""}
                  </span>

                  {canMerge(session) ? (
                    <form action={separateMergedAction}>
                      <input
                        type="hidden"
                        name="absorbedId"
                        value={absorbed.id}
                      />
                      <button
                        type="submit"
                        className="rounded-lg border border-ink-300 px-3 py-2 text-xs font-semibold text-ink-700 hover:border-ink-400 hover:bg-ink-50"
                      >
                        Separate these records again
                      </button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>

            <p className="mt-3 text-xs leading-relaxed text-ink-500">
              The submissions and notes below include everything from those
              records. Nothing was deleted, and each submission still shows the
              name and number it arrived with.
            </p>
          </section>
        ) : null}

        {/* Possible duplicates */}
        {record.duplicateCandidates.length > 0 ? (
          <div className="mt-6 rounded-card border border-amber-300 bg-amber-50 p-5">
            <h2 className="flex items-center gap-2 font-semibold text-amber-900">
              <AlertTriangle className="size-5 shrink-0" aria-hidden />
              {record.duplicateCandidates.length === 1
                ? "This may be the same person as another record"
                : "This may be the same person as other records"}
            </h2>
            <ul className="mt-3 space-y-2 text-sm">
              {record.duplicateCandidates.map((candidate) => (
                <li key={candidate.id}>
                  <Link
                    href={`/staff/patients/${candidate.otherPatientId}`}
                    className="font-semibold text-amber-900 underline underline-offset-2"
                  >
                    {candidate.otherPatientName}
                  </Link>
                  <span className="text-amber-800">
                    {" "}
                    — matched on{" "}
                    {candidate.reason === "phone_and_email"
                      ? "phone number and email address"
                      : candidate.reason === "phone"
                        ? "phone number"
                        : "email address"}
                    , flagged {relativeDay(candidate.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs leading-relaxed text-amber-800">
              Nothing has been merged. Check both records before ringing
              anyone — a shared email address is often two people in one
              household.
            </p>
            <p className="mt-3 text-sm">
              <Link
                href="/staff/duplicates"
                className="font-semibold text-amber-900 underline underline-offset-2"
              >
                Review possible duplicates
              </Link>
            </p>
          </div>
        ) : null}

        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
          <SubmissionHistory submissions={record.submissions} />

          <div className="space-y-6 lg:sticky lg:top-6">
            <FollowUpControl
              patientId={record.id}
              status={record.status}
              updatedAt={record.statusUpdatedAt}
              updatedBy={record.statusUpdatedByName}
            />
            <NotesPanel patientId={record.id} notes={notes} />
            <ChangeHistory history={record.history} />
          </div>
        </div>
      </main>
    </>
  );
}
