import Link from "next/link";
import { FileQuestion } from "lucide-react";

/**
 * A staff-styled 404 for the whole portal — an unknown patient id, a mistyped
 * URL, anything that calls `notFound()` under /staff.
 *
 * Without this, those fall through to the public site's 404, which would put
 * the marketing header, footer and WhatsApp button around a staff page.
 *
 * It also says nothing about why. Whether an id does not exist, or exists and
 * is not visible to this person, is not something a 404 should reveal.
 *
 * Note for anyone adding another one of these: Next only picks up a new
 * `not-found.tsx` when the dev server restarts. If it appears not to work,
 * restart before changing anything.
 */
export default function PatientNotFound() {
  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-4 py-20 text-center"
    >
      <FileQuestion className="size-10 text-ink-300" strokeWidth={1.5} aria-hidden />
      <h1 className="mt-5 text-2xl font-semibold text-ink-900">
        No such record
      </h1>
      <p className="mt-3 leading-relaxed text-ink-600">
        That record does not exist, or the link has been mistyped. Search for
        the person instead — a phone number is the surest way to find them.
      </p>
      <Link
        href="/staff/patients"
        className="mt-8 rounded-lg bg-brand-700 px-5 py-3 font-semibold text-white hover:bg-brand-800"
      >
        Back to the lookup
      </Link>
    </main>
  );
}
