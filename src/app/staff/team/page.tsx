import type { Metadata } from "next";
import { CheckCircle2, CircleAlert, Users } from "lucide-react";
import { requireAdmin } from "@/lib/auth/guards";
import { countActiveAdministrators, teamList } from "@/lib/staff/team";
import { accountState } from "@/lib/staff/team-policy";
import { readIssuedPassword } from "@/lib/staff/issued-password";
import { StaffHeader, StaffPageHeading } from "@/components/staff/chrome";
import {
  AccountRow,
  InviteForm,
  IssuedPasswordPanel,
} from "@/components/staff/team";
import { TEAM_PROBLEMS, type TeamProblem } from "@/components/staff/team-messages";

export const metadata: Metadata = {
  title: "Staff accounts",
  robots: { index: false, follow: false },
};

type Search = Record<string, string | string[] | undefined>;

const NOTICES: Record<string, string> = {
  invited:
    "Account created. The temporary password is below, and this is the only time it will be shown.",
};

export default async function TeamPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const session = await requireAdmin("/staff/team");

  const raw = await searchParams;
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;

  const accounts = (await teamList(session)) ?? [];
  const administrators = await countActiveAdministrators();
  const issued = await readIssuedPassword();

  const notice = NOTICES[first(raw.notice) ?? ""];
  const problem = TEAM_PROBLEMS[(first(raw.problem) ?? "") as TeamProblem];

  const withAccess = accounts.filter((a) => !a.disabledAt);
  const former = accounts.filter((a) => a.disabledAt);

  return (
    <>
      <StaffHeader user={session.user} current="team" />

      <main id="main" className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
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

        {issued ? <IssuedPasswordPanel issued={issued} back="list" /> : null}

        <StaffPageHeading
          title="Staff accounts"
          lead="Everyone who can reach the patient records, and what each of them can do."
        />

        <section aria-labelledby="with-access">
          <h2 id="with-access" className="mb-3 font-semibold text-ink-900">
            With access{" "}
            <span className="font-normal text-ink-500">
              ({withAccess.length})
            </span>
          </h2>
          <ul className="space-y-3">
            {withAccess.map((account) => (
              <AccountRow
                key={account.id}
                account={account}
                isYou={account.id === session.user.id}
              />
            ))}
          </ul>

          {administrators === 1 ? (
            <p className="mt-3 max-w-prose text-sm leading-relaxed text-ink-600">
              There is one administrator. Nothing will let you demote or
              disable the last one — the centre would have no way back into its
              own portal — so it is worth having a second before you need one.
            </p>
          ) : null}
        </section>

        {former.length > 0 ? (
          <section aria-labelledby="no-access" className="mt-10">
            <h2 id="no-access" className="mb-3 font-semibold text-ink-900">
              No longer have access{" "}
              <span className="font-normal text-ink-500">
                ({former.length})
              </span>
            </h2>
            <ul className="space-y-3">
              {former.map((account) => (
                <AccountRow
                  key={account.id}
                  account={account}
                  isYou={account.id === session.user.id}
                />
              ))}
            </ul>
            <p className="mt-3 max-w-prose text-sm leading-relaxed text-ink-600">
              These accounts are kept, not deleted. The notes and the history
              they left behind have to stay attributable to somebody, and an
              audit trail with gaps in it is not an audit trail.{" "}
              {former.some((a) => accountState(a) === "erased")
                ? "Where an account reads “Erased”, the name and email have been overwritten at the person’s request; everything they did stays recorded against the account."
                : "If a former colleague asks for their details to be removed, that can be done from their account page."}
            </p>
          </section>
        ) : null}

        <section className="mt-10" aria-labelledby="add-someone">
          <h2 id="add-someone" className="sr-only">
            Add someone
          </h2>
          <InviteForm />
        </section>

        <p className="mt-8 flex max-w-prose items-start gap-2 text-xs leading-relaxed text-ink-500">
          <Users className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Only administrators can see this page. Every change made here is
            recorded against your account — who was added, whose role changed,
            whose access was taken away. Reading the list is not: there are no
            patient details on it.
          </span>
        </p>
      </main>
    </>
  );
}
