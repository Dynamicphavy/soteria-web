import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CheckCircle2,
  CircleAlert,
  KeyRound,
  ShieldCheck,
  UserMinus,
  UserX,
} from "lucide-react";
import { requireAdmin } from "@/lib/auth/guards";
import { viewMember } from "@/lib/staff/team";
import {
  accountState,
  ROLE_LABELS,
  ROLE_SUMMARY,
  STAFF_ROLES,
} from "@/lib/staff/team-policy";
import { readIssuedPassword } from "@/lib/staff/issued-password";
import {
  changeMemberRoleAction,
  eraseMemberAction,
  resetMemberPasswordAction,
  setMemberAccessAction,
} from "@/lib/staff/team-actions";
import { StaffHeader } from "@/components/staff/chrome";
import {
  AccountFacts,
  AccountStateBadge,
  IssuedPasswordPanel,
  primaryButtonClass,
  quietButtonClass,
} from "@/components/staff/team";
import {
  TEAM_PROBLEMS,
  type TeamProblem,
} from "@/components/staff/team-messages";
import { cn } from "@/components/ui";

/**
 * No name in the title.
 *
 * The same rule as every patient screen in the portal: a tab title ends up
 * in browser history, in a screen recording, in whatever a projector is
 * showing. This page holds no patient data, but it holds the list of people
 * who can reach it, which is not much less sensitive.
 */
export const metadata: Metadata = {
  title: "Staff account",
  robots: { index: false, follow: false },
};

type Search = Record<string, string | string[] | undefined>;

const NOTICES: Record<string, string> = {
  role_changed: "Role changed.",
  disabled:
    "Access taken away. Any session they had open has ended, and their notes and history stay exactly where they are.",
  enabled: "Access restored. They can sign in again.",
  password_issued:
    "A new password, below. Any session they had open has ended, and they will have to choose their own password when they sign in.",
  erased:
    "Their name and email address have been overwritten. The account is kept, with no identity attached, so that the notes and history they left stay attributable to one person.",
};

export default async function TeamMemberPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  const session = await requireAdmin("/staff/team");

  const { id } = await params;
  const account = await viewMember(session, id);
  if (!account) notFound();

  const raw = await searchParams;
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;

  const notice = NOTICES[first(raw.notice) ?? ""];
  const problem = TEAM_PROBLEMS[(first(raw.problem) ?? "") as TeamProblem];

  const issuedAll = await readIssuedPassword();
  // A password stashed for a different account has no business on this page.
  const issued = issuedAll?.accountId === account.id ? issuedAll : null;

  const state = accountState(account);
  const isYou = account.id === session.user.id;

  // Note what is *not* guarded here: "this would leave no administrator".
  // It cannot happen from this screen. Removing the last administrator means
  // demoting or disabling the only one with the role, and the only person who
  // could be is whoever is reading this — which the rule below refuses first.
  // The check in `src/lib/db/staff-accounts.ts` and the trigger in 0006 are
  // what cover the paths that do not come through here.

  // Two reasons the forms are not shown, each with its own explanation.
  const locked = isYou
    ? ("self" as const)
    : state === "erased"
      ? ("erased" as const)
      : null;

  return (
    <>
      <StaffHeader user={session.user} current="team" />

      <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
        <p className="mb-6 text-sm">
          <Link
            href="/staff/team"
            className="font-semibold text-brand-700 hover:underline"
          >
            ← All staff accounts
          </Link>
        </p>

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

        {issued ? <IssuedPasswordPanel issued={issued} back="member" /> : null}

        <header className="mb-6">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold text-ink-900">
              {account.name}
            </h1>
            <AccountStateBadge state={state} />
            {account.role === "administrator" ? (
              <ShieldCheck
                className="size-5 shrink-0 text-brand-600"
                aria-label="Administrator"
              />
            ) : null}
          </div>
          {isYou ? (
            <p className="mt-1.5 text-ink-600">This is your own account.</p>
          ) : null}
        </header>

        <section className="rounded-card border border-ink-200 bg-white p-5">
          <h2 className="sr-only">Account details</h2>
          <AccountFacts account={account} />
        </section>

        {locked === "self" ? (
          <section className="mt-6 rounded-card border border-ink-200 bg-ink-50 p-5">
            <h2 className="font-semibold text-ink-900">
              You cannot change your own account here
            </h2>
            <p className="mt-2 max-w-prose text-sm leading-relaxed text-ink-600">
              Not your role, not your access, not your password. Each of those
              would sign you out part-way through, or quietly take away the
              page you are standing on. A colleague with the administrator role
              can change the first two; the third is{" "}
              <Link
                href="/staff/change-password"
                className="font-semibold text-brand-700 hover:underline"
              >
                Change password
              </Link>
              , which asks for your current one — as it should.
            </p>
          </section>
        ) : locked === "erased" ? (
          <section className="mt-6 rounded-card border border-ink-200 bg-ink-50 p-5">
            <h2 className="font-semibold text-ink-900">
              This account’s details have been erased
            </h2>
            <p className="mt-2 max-w-prose text-sm leading-relaxed text-ink-600">
              The name and email address were overwritten on{" "}
              {account.anonymisedAt
                ? account.anonymisedAt.toISOString().slice(0, 10)
                : "an earlier date"}
              . The row is kept so that the {account.noteCount}{" "}
              {account.noteCount === 1 ? "note" : "notes"} and the audit
              entries left behind stay attributable to one person, now
              anonymous. There is nothing further to do with it, and it can
              never be signed in to again.
            </p>
          </section>
        ) : (
          <>
            {/* -------- role -------- */}
            <section
              aria-labelledby="role"
              className="mt-6 rounded-card border border-ink-200 bg-white p-5"
            >
              <h2 id="role" className="font-semibold text-ink-900">
                What they can do
              </h2>

              <form action={changeMemberRoleAction} className="mt-4">
                <input type="hidden" name="accountId" value={account.id} />
                <fieldset>
                  <legend className="sr-only">Role</legend>
                  <div className="space-y-2">
                    {STAFF_ROLES.map((role) => (
                      <label
                        key={role}
                        className="flex cursor-pointer items-start gap-3 rounded-lg border border-ink-200 p-3 hover:bg-ink-50"
                      >
                        <input
                          type="radio"
                          name="role"
                          value={role}
                          defaultChecked={account.role === role}
                          className="mt-1 size-4 shrink-0"
                        />
                        <span>
                          <span className="block text-sm font-semibold text-ink-900">
                            {ROLE_LABELS[role]}
                          </span>
                          <span className="block text-sm leading-relaxed text-ink-600">
                            {ROLE_SUMMARY[role]}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                  <button type="submit" className={cn(primaryButtonClass, "mt-4")}>
                    Save the role
                  </button>
                </fieldset>
              </form>
            </section>

            {/* -------- password -------- */}
            <section
              aria-labelledby="password"
              className="mt-6 rounded-card border border-ink-200 bg-white p-5"
            >
              <h2
                id="password"
                className="flex items-center gap-2 font-semibold text-ink-900"
              >
                <KeyRound className="size-5 shrink-0 text-ink-400" aria-hidden />
                Issue a new password
              </h2>
              <p className="mt-2 max-w-prose text-sm leading-relaxed text-ink-600">
                For somebody who has forgotten theirs, or whose password may
                have been seen by someone else. It is generated here and shown
                once, for you to give them directly — nothing is emailed. Every
                session they have open ends immediately, and they must choose
                their own password before the portal opens to them again.
              </p>
              <form action={resetMemberPasswordAction} className="mt-4">
                <input type="hidden" name="accountId" value={account.id} />
                <button type="submit" className={quietButtonClass}>
                  <KeyRound className="size-4" aria-hidden />
                  Issue a new password
                </button>
              </form>
            </section>

            {/* -------- access -------- */}
            <section
              aria-labelledby="access"
              className="mt-6 rounded-card border border-ink-200 bg-white p-5"
            >
              <h2
                id="access"
                className="flex items-center gap-2 font-semibold text-ink-900"
              >
                <UserMinus className="size-5 shrink-0 text-ink-400" aria-hidden />
                {account.disabledAt ? "Give access back" : "Take access away"}
              </h2>
              <p className="mt-2 max-w-prose text-sm leading-relaxed text-ink-600">
                {account.disabledAt
                  ? "They will be able to sign in again with the password they had. If they no longer have it, issue a new one above."
                  : "This is what to do when somebody leaves, or on the day a laptop goes missing. They stop being able to sign in, any session they have open ends on their next click, and nothing they wrote is touched. It can be undone."}
              </p>
              <form action={setMemberAccessAction} className="mt-4">
                <input type="hidden" name="accountId" value={account.id} />
                <input
                  type="hidden"
                  name="disabled"
                  value={account.disabledAt ? "no" : "yes"}
                />
                <button type="submit" className={quietButtonClass}>
                  {account.disabledAt ? "Give access back" : "Take access away"}
                </button>
              </form>
            </section>

            {/* -------- erase -------- */}
            {account.disabledAt ? (
              <section
                aria-labelledby="erase"
                className="mt-6 rounded-card border border-accent-300 bg-accent-500/[0.03] p-5"
              >
                <h2
                  id="erase"
                  className="flex items-center gap-2 font-semibold text-ink-900"
                >
                  <UserX className="size-5 shrink-0 text-accent-600" aria-hidden />
                  Erase their details
                </h2>
                <p className="mt-2 max-w-prose text-sm leading-relaxed text-ink-700">
                  For a former colleague who has asked for their personal
                  details to be removed. Their name and email address are
                  overwritten in place and cannot be recovered.
                </p>
                <div className="mt-3 max-w-prose rounded-lg border border-ink-200 bg-white p-3 text-sm leading-relaxed text-ink-600">
                  <p className="font-semibold text-ink-800">
                    What this does not do
                  </p>
                  <p className="mt-1">
                    The account row stays, and so does everything done under
                    it: {account.noteCount}{" "}
                    {account.noteCount === 1 ? "note" : "notes"} and every
                    audit entry remain, attributed to one person who is now
                    anonymous. Deleting the row instead would scatter that
                    attribution across empty columns — less useful to the
                    centre, and no more private to them.
                  </p>
                </div>
                <form action={eraseMemberAction} className="mt-4">
                  <input type="hidden" name="accountId" value={account.id} />
                  <label className="flex items-start gap-3 text-sm text-ink-800">
                    <input
                      type="checkbox"
                      name="confirm"
                      value="yes"
                      required
                      className="mt-0.5 size-4 shrink-0"
                    />
                    <span>
                      I understand this cannot be undone, and that their name
                      and email address will be gone for good.
                    </span>
                  </label>
                  <button
                    type="submit"
                    className="mt-4 inline-flex items-center gap-2 rounded-lg border border-accent-500 px-4 py-2.5 text-sm font-semibold text-accent-700 transition-colors hover:bg-accent-500 hover:text-white"
                  >
                    <UserX className="size-4" aria-hidden />
                    Erase their details
                  </button>
                </form>
              </section>
            ) : null}
          </>
        )}

        <p className="mt-8 max-w-prose text-xs leading-relaxed text-ink-500">
          Every change on this page is recorded against your account, with the
          id of the account it changed and what changed about it — never a name,
          an email address or a password.
        </p>
      </main>
    </>
  );
}
