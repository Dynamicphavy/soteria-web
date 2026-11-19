import Link from "next/link";
import { KeyRound, Mail, ShieldCheck, UserPlus } from "lucide-react";
import type { StaffAccount } from "@/lib/db/staff-accounts";
import {
  accountState,
  ACCOUNT_STATE_LABELS,
  ROLE_LABELS,
  ROLE_SUMMARY,
  STAFF_ROLES,
  type AccountState,
} from "@/lib/staff/team-policy";
import {
  hideIssuedPasswordAction,
  inviteMemberAction,
} from "@/lib/staff/team-actions";
import type { IssuedPassword } from "@/lib/staff/issued-password";
import { formatDate, relativeDay } from "@/lib/format";
import { cn } from "@/components/ui";

/**
 * Nothing here is a client component.
 *
 * Every control on these screens is a link or a plain form, so account
 * management works with JavaScript off — which matters more here than
 * anywhere else in the portal: this is the screen somebody reaches for when
 * something has already gone wrong.
 */

const STATE_STYLES: Record<AccountState, string> = {
  active: "border-emerald-300 bg-emerald-50 text-emerald-900",
  awaiting_password: "border-amber-300 bg-amber-50 text-amber-900",
  disabled: "border-ink-300 bg-ink-50 text-ink-600",
  erased: "border-ink-300 bg-ink-100 text-ink-500",
};

export function AccountStateBadge({ state }: { state: AccountState }) {
  return (
    <span
      className={cn(
        "inline-block rounded-full border px-2 py-0.5 text-xs font-semibold",
        STATE_STYLES[state],
      )}
    >
      {ACCOUNT_STATE_LABELS[state]}
    </span>
  );
}

export const inputClass =
  "w-full rounded-lg border border-ink-300 bg-white px-3 py-2.5 text-base text-ink-900 placeholder:text-ink-400 hover:border-ink-400 focus:border-brand-500 focus:outline-none";

export const primaryButtonClass =
  "inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-800";

export const quietButtonClass =
  "inline-flex items-center gap-2 rounded-lg border border-ink-300 px-3 py-2 text-sm font-medium text-ink-700 transition-colors hover:border-ink-400 hover:bg-ink-50";

/* ------------------------------------------------------------------ */
/* The list                                                            */
/* ------------------------------------------------------------------ */

export function AccountRow({
  account,
  isYou,
}: {
  account: StaffAccount;
  isYou: boolean;
}) {
  const state = accountState(account);

  return (
    <li className="rounded-card border border-ink-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-semibold text-ink-900">
            <Link
              href={`/staff/team/${account.id}`}
              className="text-brand-800 underline decoration-brand-300 underline-offset-2 hover:decoration-brand-700"
            >
              {account.name}
            </Link>
            {isYou ? (
              <span className="rounded border border-brand-300 bg-brand-50 px-1.5 py-0.5 text-xs font-medium text-brand-800">
                You
              </span>
            ) : null}
            {account.role === "administrator" ? (
              <ShieldCheck
                className="size-4 shrink-0 text-brand-600"
                aria-label="Administrator"
              />
            ) : null}
          </p>

          <p className="mt-1 flex items-center gap-1.5 text-sm break-all text-ink-600">
            <Mail className="size-4 shrink-0 text-ink-400" aria-hidden />
            {account.anonymisedAt ? (
              <span className="text-ink-400">Details erased</span>
            ) : (
              account.email
            )}
          </p>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <AccountStateBadge state={state} />
          <p className="text-xs text-ink-500">{ROLE_LABELS[account.role]}</p>
        </div>
      </div>

      <p className="mt-3 text-xs text-ink-500">
        {account.lastSignedInAt
          ? `Last signed in ${relativeDay(account.lastSignedInAt)}`
          : "Has never signed in"}
        {" · "}
        Added {formatDate(account.createdAt)}
        {account.noteCount > 0
          ? ` · ${account.noteCount} ${account.noteCount === 1 ? "note" : "notes"} written`
          : ""}
      </p>
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* A password, shown once                                              */
/* ------------------------------------------------------------------ */

/**
 * The one place in the portal that shows a secret.
 *
 * It is shown rather than sent because the centre has no notification
 * service and the brief leaves that decision open — so the only channel is an
 * administrator reading it to the person. That is also the safer of the two:
 * a password emailed to somebody is a password sitting in a mailbox.
 *
 * `back` is where "Hide this" returns to, which is the page the notice is on.
 */
export function IssuedPasswordPanel({
  issued,
  back,
}: {
  issued: IssuedPassword;
  back: "list" | "member";
}) {
  return (
    <section
      aria-labelledby="issued-password"
      className="mb-6 rounded-card border-2 border-brand-400 bg-brand-50 p-5"
    >
      <h2
        id="issued-password"
        className="flex items-center gap-2 font-semibold text-brand-900"
      >
        <KeyRound className="size-5 shrink-0" aria-hidden />
        {issued.reason === "invited"
          ? `Temporary password for ${issued.name}`
          : `New password for ${issued.name}`}
      </h2>

      <p className="mt-3">
        <code className="inline-block rounded-lg border border-brand-300 bg-white px-4 py-3 font-mono text-lg tracking-wide text-ink-900 select-all">
          {issued.password}
        </code>
      </p>

      <p className="mt-3 max-w-prose text-sm leading-relaxed text-brand-900">
        Give this to them directly — in person, or by a channel other than the
        email address on the account. They have to choose their own password
        the first time they sign in; nothing in the portal opens until they
        do.
      </p>

      <p className="mt-2 max-w-prose text-sm leading-relaxed text-brand-900">
        <strong className="font-semibold">
          This cannot be shown again.
        </strong>{" "}
        It is not stored anywhere in readable form. If it is lost, issue
        another one. It disappears from this screen by itself in a couple of
        minutes.
      </p>

      <form action={hideIssuedPasswordAction} className="mt-4">
        {back === "member" ? (
          <input type="hidden" name="accountId" value={issued.accountId} />
        ) : null}
        <button type="submit" className={quietButtonClass}>
          Hide this
        </button>
      </form>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Inviting                                                            */
/* ------------------------------------------------------------------ */

export function InviteForm() {
  return (
    <form
      action={inviteMemberAction}
      className="rounded-card border border-ink-200 bg-white p-5"
    >
      <h2 className="flex items-center gap-2 font-semibold text-ink-900">
        <UserPlus className="size-5 shrink-0 text-ink-400" aria-hidden />
        Add someone
      </h2>

      <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-ink-600">
        Creates the account and shows a temporary password once, for you to
        give them directly. Nothing is emailed.
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="name"
            className="mb-1.5 block text-sm font-semibold text-ink-800"
          >
            Their name
          </label>
          <input
            id="name"
            name="name"
            type="text"
            required
            autoComplete="off"
            maxLength={120}
            className={inputClass}
          />
        </div>

        <div>
          <label
            htmlFor="email"
            className="mb-1.5 block text-sm font-semibold text-ink-800"
          >
            Their email address
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="off"
            maxLength={254}
            className={inputClass}
          />
          <p className="mt-1.5 text-xs text-ink-500">
            Used to sign in. Nothing is sent to it.
          </p>
        </div>
      </div>

      <fieldset className="mt-4">
        <legend className="mb-2 text-sm font-semibold text-ink-800">
          What they can do
        </legend>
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
                defaultChecked={role === "staff"}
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
      </fieldset>

      <button type="submit" className={cn(primaryButtonClass, "mt-4")}>
        <UserPlus className="size-4" aria-hidden />
        Create the account
      </button>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Small shared bits for the member page                               */
/* ------------------------------------------------------------------ */

export function AccountFacts({ account }: { account: StaffAccount }) {
  return (
    <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
      <div>
        <dt className="font-semibold text-ink-800">Email address</dt>
        <dd className="break-all text-ink-600">
          {account.anonymisedAt ? "Erased" : account.email}
        </dd>
      </div>
      <div>
        <dt className="font-semibold text-ink-800">Role</dt>
        <dd className="text-ink-600">{ROLE_LABELS[account.role]}</dd>
      </div>
      <div>
        <dt className="font-semibold text-ink-800">Added</dt>
        <dd className="text-ink-600">{formatDate(account.createdAt)}</dd>
      </div>
      <div>
        <dt className="font-semibold text-ink-800">Last signed in</dt>
        <dd className="text-ink-600">
          {account.lastSignedInAt
            ? relativeDay(account.lastSignedInAt)
            : "Never"}
        </dd>
      </div>
      <div>
        <dt className="font-semibold text-ink-800">Open sessions</dt>
        <dd className="text-ink-600">
          {account.activeSessions === 0
            ? "None"
            : `${account.activeSessions} ${
                account.activeSessions === 1 ? "session" : "sessions"
              }`}
        </dd>
      </div>
      <div>
        <dt className="font-semibold text-ink-800">Notes written</dt>
        <dd className="text-ink-600">
          {account.noteCount}
          {account.noteCount > 0 ? " — which is why this account is kept" : ""}
        </dd>
      </div>
    </dl>
  );
}
