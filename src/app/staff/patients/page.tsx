import type { Metadata } from "next";
import { CheckCircle2 } from "lucide-react";
import { requireStaff } from "@/lib/auth/guards";
import { lookupPatients, parseLookupParams } from "@/lib/staff/lookup";
import { StaffHeader, StaffPageHeading } from "@/components/staff/chrome";
import { LookupForm } from "@/components/staff/lookup-form";
import { LookupResults } from "@/components/staff/lookup-results";

export const metadata: Metadata = {
  title: "Patient lookup",
  robots: { index: false, follow: false },
};

type Search = Record<string, string | string[] | undefined>;

export default async function PatientLookupPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const session = await requireStaff("/staff/patients");

  const raw = await searchParams;
  // Filters are narrowed against their allowed values; the page number is
  // clamped. Nothing from the query string reaches a query unparsed.
  const params = parseLookupParams(raw);

  // Audited inside: who looked, when, and how much they saw — never what they
  // typed, because what they typed is usually somebody's name.
  const page = await lookupPatients(session, params);

  const passwordChanged = raw["password-changed"] === "1";

  return (
    <>
      <StaffHeader user={session.user} current="patients" />

      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {passwordChanged ? (
          <div
            role="status"
            className="mb-8 flex items-start gap-3 rounded-card border border-emerald-300 bg-emerald-50 p-4 text-emerald-900"
          >
            <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden />
            <p className="font-medium">
              Your password has been changed. Any other sessions have been
              signed out.
            </p>
          </div>
        ) : null}

        <StaffPageHeading
          title="Patient lookup"
          lead="Everyone who has booked a scan or sent a message through the website."
        />

        <LookupForm params={params} />

        <LookupResults
          params={params}
          results={page.results}
          total={page.total}
          page={page.page}
          pageCount={page.pageCount}
          pageSize={page.pageSize}
        />

        <p className="mt-8 text-xs leading-relaxed text-ink-500">
          These are people’s contact details. Look up only the records you need
          for the work in front of you — every search is recorded against your
          account.
        </p>
      </main>
    </>
  );
}
