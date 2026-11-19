import {
  CalendarCheck,
  Clock,
  FileText,
  Mail,
  MessageSquare,
  Stethoscope,
  UserRoundCheck,
} from "lucide-react";
import type { SubmissionRecord } from "@/lib/db/patients";
import { SOURCE_LABELS } from "@/lib/db/search-terms";
import { getService } from "@/lib/site-config";
import { formatDateTime, relativeDay } from "@/lib/format";
import { cn } from "@/components/ui";

function Detail({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof Clock;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-ink-400" aria-hidden />
      <div className="min-w-0">
        <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">
          {label}
        </dt>
        <dd className="text-sm text-ink-800">{children}</dd>
      </div>
    </div>
  );
}

/**
 * What one person actually sent, in their own words.
 *
 * The identity fields are shown per submission rather than only at the top of
 * the record, because they can differ: the patient row is our best current
 * guess, these are what was typed. When they disagree, that is worth seeing,
 * not smoothing over.
 */
function SubmissionCard({ submission }: { submission: SubmissionRecord }) {
  const appointment =
    submission.detail?.kind === "appointment" ? submission.detail : null;
  const contact = submission.detail?.kind === "contact" ? submission.detail : null;

  const service = appointment ? getService(appointment.serviceSlug) : undefined;

  return (
    <li className="rounded-card border border-ink-200 bg-white">
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 rounded-t-card border-b px-5 py-3",
          appointment
            ? "border-brand-200 bg-brand-50"
            : "border-sky-200 bg-sky-50",
        )}
      >
        <h3 className="flex items-center gap-2 font-semibold text-ink-900">
          {appointment ? (
            <CalendarCheck className="size-5 text-brand-700" aria-hidden />
          ) : (
            <MessageSquare className="size-5 text-sky-700" aria-hidden />
          )}
          {SOURCE_LABELS[submission.source]}
          {service ? (
            <span className="font-normal text-ink-600">· {service.short}</span>
          ) : null}
        </h3>

        <time
          dateTime={submission.submittedAt.toISOString()}
          className="text-sm text-ink-600"
          title={formatDateTime(submission.submittedAt)}
        >
          {formatDateTime(submission.submittedAt)} ·{" "}
          {relativeDay(submission.submittedAt)}
        </time>
      </div>

      <div className="px-5 py-4">
        <dl className="grid gap-4 sm:grid-cols-2">
          <Detail icon={UserRoundCheck} label="Name as given">
            {submission.submittedName}
          </Detail>

          <Detail icon={Clock} label="Contact as given">
            {submission.submittedPhone ?? "—"}
            {submission.submittedEmail ? (
              <span className="block break-all">{submission.submittedEmail}</span>
            ) : null}
          </Detail>

          {appointment ? (
            <>
              <Detail icon={Stethoscope} label="Scan requested">
                {service?.name ?? appointment.serviceSlug}
              </Detail>
              <Detail icon={CalendarCheck} label="Preferred time">
                {appointment.preferredDate ?? "Not given"}
                {appointment.preferredTime
                  ? ` · ${appointment.preferredTime}`
                  : null}
              </Detail>
              <Detail icon={FileText} label="Referring doctor">
                {appointment.referringDoctor ?? "None given"}
              </Detail>
              <Detail icon={UserRoundCheck} label="Consent to be contacted">
                {appointment.consentGiven ? "Given" : "Not given"}
              </Detail>
              {appointment.notes ? (
                <div className="sm:col-span-2">
                  <Detail icon={FileText} label="What they told us">
                    <span className="whitespace-pre-line">{appointment.notes}</span>
                  </Detail>
                </div>
              ) : null}
            </>
          ) : null}

          {contact ? (
            <>
              <Detail icon={Mail} label="Subject">
                {contact.subject ?? "None given"}
              </Detail>
              <div className="sm:col-span-2">
                <Detail icon={MessageSquare} label="Message">
                  <span className="whitespace-pre-line">{contact.message}</span>
                </Detail>
              </div>
            </>
          ) : null}

          {!appointment && !contact ? (
            <p className="text-sm text-ink-500 sm:col-span-2">
              This submission’s details are missing from the database. The
              submission itself is recorded; the source-specific row is not.
            </p>
          ) : null}
        </dl>
      </div>
    </li>
  );
}

export function SubmissionHistory({
  submissions,
  // The duplicate comparison screen shows two of these at once, so the
  // heading id cannot be a constant.
  headingId = "submissions-heading",
  title = "Submissions",
}: {
  submissions: SubmissionRecord[];
  headingId?: string;
  title?: string;
}) {
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="font-semibold text-ink-900">
        {title}
        <span className="ml-2 font-normal text-ink-500">
          {submissions.length}, newest first
        </span>
      </h2>

      {submissions.length === 0 ? (
        <p className="mt-3 rounded-card border border-ink-200 bg-white p-5 text-sm text-ink-500">
          No submissions on this record.
        </p>
      ) : (
        <ul className="mt-3 space-y-4">
          {submissions.map((submission) => (
            <SubmissionCard key={submission.id} submission={submission} />
          ))}
        </ul>
      )}
    </section>
  );
}
