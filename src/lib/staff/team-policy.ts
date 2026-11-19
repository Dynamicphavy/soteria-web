/**
 * Vocabulary for staff account management.
 *
 * No imports, for the same reason as `note-policy.ts` and
 * `duplicate-policy.ts`: the screens and the queries have to agree on what a
 * role is called and what state an account is in, and the screens must not
 * drag `node:crypto` or the database driver into the browser bundle to find
 * out.
 *
 * The roles are spelled out here rather than imported from
 * `src/lib/auth/store.ts`, which cannot be reached from a client component.
 * They are the same two the `staff_user.role` CHECK constraint allows, and
 * `parseStaffRole` is the only way a string from a form becomes one.
 */

export const STAFF_ROLES = ["administrator", "staff"] as const;
export type StaffRoleName = (typeof STAFF_ROLES)[number];

export const ROLE_LABELS: Record<StaffRoleName, string> = {
  administrator: "Administrator",
  staff: "Staff",
};

/** What each role can actually do, in the words the portal uses elsewhere. */
export const ROLE_SUMMARY: Record<StaffRoleName, string> = {
  administrator:
    "Everything staff can do, and may merge records, separate a merge again, " +
    "and manage these accounts.",
  staff:
    "Look patients up, read a record, set a follow-up status, write notes, " +
    "and mark a flagged pair as two different people.",
};

export function parseStaffRole(
  value: string | null | undefined,
): StaffRoleName | undefined {
  return STAFF_ROLES.find((role) => role === value);
}

/* ------------------------------------------------------------------ */
/* What state an account is in                                         */
/* ------------------------------------------------------------------ */

/**
 * One derived word for the state of an account, in the order an account
 * tends to pass through them.
 *
 * `erased` is `disabled` plus "and we have overwritten who this was". It is a
 * separate state because a row whose name reads "Former member of staff" is
 * otherwise indistinguishable from a data-entry mistake, and staff looking at
 * this screen deserve to know which they are seeing.
 */
export const ACCOUNT_STATES = [
  "awaiting_password",
  "active",
  "disabled",
  "erased",
] as const;
export type AccountState = (typeof ACCOUNT_STATES)[number];

export const ACCOUNT_STATE_LABELS: Record<AccountState, string> = {
  awaiting_password: "Has not signed in yet",
  active: "Active",
  disabled: "No access",
  erased: "Erased",
};

export function parseAccountState(
  value: string | null | undefined,
): AccountState | undefined {
  return ACCOUNT_STATES.find((state) => state === value);
}

export function accountState(account: {
  disabledAt: Date | null;
  anonymisedAt: Date | null;
  mustChangePassword: boolean;
  lastSignedInAt: Date | null;
}): AccountState {
  if (account.anonymisedAt) return "erased";
  if (account.disabledAt) return "disabled";
  // A temporary password that has never been used is a different thing from
  // one a colleague is being asked to replace: the first means the account
  // has not started, the second that it is in use and simply needs a new
  // password. `lastSignedInAt` is what tells them apart.
  if (account.mustChangePassword && !account.lastSignedInAt) {
    return "awaiting_password";
  }
  return "active";
}

/* ------------------------------------------------------------------ */
/* What an administrator may type                                      */
/* ------------------------------------------------------------------ */

export const MAX_STAFF_NAME_LENGTH = 120;
export const MAX_STAFF_EMAIL_LENGTH = 254;

/**
 * Returns a sentence to show, or null when the value is fine.
 *
 * Deliberately lenient about what a name looks like. Nigerian names carry
 * apostrophes, hyphens and accented characters, and a validator that rejects
 * them is a validator that tells a colleague their own name is invalid. The
 * only things refused are an empty value, something implausibly long, and
 * control characters, which are never typed on purpose.
 */
export function nameProblem(value: string): string | null {
  const name = value.trim();
  if (name.length === 0) return "Enter their name.";
  if (name.length > MAX_STAFF_NAME_LENGTH) {
    return `Keep the name under ${MAX_STAFF_NAME_LENGTH} characters.`;
  }
  if (/[\u0000-\u001f\u007f]/.test(name)) {
    return "That name contains characters we cannot store. Please retype it.";
  }
  return null;
}

/**
 * A shape check, not a proof of delivery.
 *
 * No regular expression decides whether an address exists, and the portal
 * never sends to it — a temporary password is read out to the person, not
 * emailed. So this rejects only what cannot be an address at all, and leaves
 * the rest to the administrator who typed it.
 */
export function emailProblem(value: string): string | null {
  const email = value.trim();
  if (email.length === 0) return "Enter their email address.";
  if (email.length > MAX_STAFF_EMAIL_LENGTH) {
    return "That email address is too long.";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return "That does not look like an email address.";
  }
  return null;
}
