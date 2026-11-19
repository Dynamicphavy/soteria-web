/**
 * Staff account management, with authorisation attached.
 *
 * Administrators only, all of it — reading the list included. That is a
 * stronger rule than the one on patient records, where any member of staff
 * may look somebody up, and it is deliberate: this screen is the list of
 * everyone who can reach the patient records, which is exactly the list
 * somebody probing the portal would most like to have.
 *
 * One rule runs through every mutation here: **an administrator does not act
 * on their own account from this screen.** Not their role, not their access,
 * not their password. Every one of those three either signs them out
 * mid-change or quietly takes away the page they are standing on, and each
 * has a better route — a colleague for the first two, /staff/change-password
 * for the third. It also means the "do not remove the last administrator"
 * rule is never the only thing standing between a mis-click and a locked-out
 * centre.
 *
 * Reads are not audited. The audit trail exists for access to *patient*
 * data, and there is none here; writes are all recorded, because a change to
 * who has access is exactly the kind of thing somebody later needs to be
 * able to account for.
 */

import { getDb } from "../db/client";
import {
  anonymiseStaffAccount,
  countActiveAdministrators,
  getStaffAccount,
  issueTemporaryPassword,
  listStaffAccounts,
  setStaffAccess,
  setStaffRole,
  type AccountFailure,
  type StaffAccount,
} from "../db/staff-accounts";
import {
  createStaffUser,
  findStaffUserByEmail,
  normalizeStaffEmail,
  type StaffSession,
} from "../auth/store";
import { generateTemporaryPassword } from "../auth/passwords";
import { hasRole } from "../auth/roles";
import { isUuid } from "./record";
import {
  emailProblem,
  nameProblem,
  parseStaffRole,
  type StaffRoleName,
} from "./team-policy";

export type { StaffAccount };
export { countActiveAdministrators };

/** True when this person may see and change staff accounts. */
export function canManageTeam(session: StaffSession): boolean {
  return hasRole(session.user.role, "administrator");
}

/* ------------------------------------------------------------------ */
/* Results                                                             */
/* ------------------------------------------------------------------ */

/**
 * As in duplicate review: a code the caller can branch on, and a sentence
 * for the person reading the screen. Nothing downstream should ever have to
 * match on the wording.
 */
export type TeamFailure =
  | AccountFailure
  | "forbidden"
  | "self"
  | "invalid"
  | "duplicate";

export type TeamResult =
  | { ok: true; message: string }
  | { ok: false; code: TeamFailure; message: string };

/** A result that also carries a password to show once and never again. */
export type TeamResultWithPassword = TeamResult & {
  password?: string;
  accountId?: string;
  /** Whose password it is, taken from the record rather than from the form. */
  accountName?: string;
};

const FORBIDDEN: TeamResult = {
  ok: false,
  code: "forbidden",
  message: "Only an administrator can manage staff accounts.",
};

const NO_SUCH_ACCOUNT: TeamResult = {
  ok: false,
  code: "unknown",
  message: "There is no such account.",
};

const SELF: TeamResult = {
  ok: false,
  code: "self",
  message:
    "You cannot change your own account here. Ask another administrator, " +
    "or use “Change password” if that is what you need.",
};

const LAST_ADMINISTRATOR: TeamResult = {
  ok: false,
  code: "last_administrator",
  message:
    "That is the only administrator with access. Give somebody else the " +
    "administrator role first, or nobody will be able to grant access to " +
    "anyone again.",
};

const ERASED: TeamResult = {
  ok: false,
  code: "erased",
  message:
    "That account's details have been erased. It is kept so that old notes " +
    "stay attributable, and it cannot be used again.",
};

/** Turns a data-layer reason into something to say out loud. */
function explain(reason: AccountFailure, what: string): TeamResult {
  switch (reason) {
    case "unknown":
      return NO_SUCH_ACCOUNT;
    case "last_administrator":
      return LAST_ADMINISTRATOR;
    case "erased":
      return ERASED;
    case "still_active":
      return {
        ok: false,
        code: "still_active",
        message:
          "Take that account's access away first. Erasing somebody's details " +
          "while they can still sign in would be a mistake, not a decision.",
      };
    case "unchanged":
      return {
        ok: false,
        code: "unchanged",
        message: `That account is already ${what}. Nothing has changed.`,
      };
  }
}

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

export async function teamList(
  session: StaffSession,
): Promise<StaffAccount[] | null> {
  if (!canManageTeam(session)) return null;
  return listStaffAccounts(await getDb());
}

export async function viewMember(
  session: StaffSession,
  accountId: string,
): Promise<StaffAccount | null> {
  if (!canManageTeam(session)) return null;
  if (!isUuid(accountId)) return null;
  return getStaffAccount(accountId, await getDb());
}

/* ------------------------------------------------------------------ */
/* Inviting                                                            */
/* ------------------------------------------------------------------ */

export type InviteRequest = {
  name: string;
  email: string;
  role: string;
};

/**
 * Creates an account and hands back a password to read out once.
 *
 * "Invite" is the word the brief uses, but nothing is sent: the portal has no
 * email service, and the open question about notification services is one the
 * centre has not answered yet. So this creates the account and returns the
 * temporary password for the administrator to give the person directly —
 * which is also the safer of the two designs, because a password emailed to
 * an address is a password sitting in a mailbox.
 */
export async function inviteMember(
  session: StaffSession,
  request: InviteRequest,
): Promise<TeamResultWithPassword> {
  if (!canManageTeam(session)) return FORBIDDEN;

  const name = request.name.trim();
  const email = normalizeStaffEmail(request.email);
  const role = parseStaffRole(request.role);

  const problem = nameProblem(name) ?? emailProblem(email);
  if (problem) return { ok: false, code: "invalid", message: problem };
  if (!role) {
    return {
      ok: false,
      code: "invalid",
      message: "Choose whether this account is staff or an administrator.",
    };
  }

  const db = await getDb();

  // Checked here for the message, not for correctness: the unique index on
  // lower(email) is what actually stops two accounts for one person, and it
  // would reject the insert on its own.
  const existing = await findStaffUserByEmail(email, db);
  if (existing) {
    return {
      ok: false,
      code: "duplicate",
      message: existing.disabledAt
        ? "There is already an account for that address, with its access " +
          "turned off. Give it access back rather than making a second one."
        : "There is already an account for that address.",
    };
  }

  const password = generateTemporaryPassword();
  const user = await createStaffUser(
    {
      email,
      name,
      role,
      password,
      // The password came from us, so it is not theirs until they replace it.
      // `requireStaff` will not let them past the change-password page.
      mustChangePassword: true,
      actorUserId: session.user.id,
    },
    db,
  );

  return {
    ok: true,
    accountId: user.id,
    accountName: user.name,
    password,
    message: `Account created for ${user.name}.`,
  };
}

/* ------------------------------------------------------------------ */
/* Changing an account                                                 */
/* ------------------------------------------------------------------ */

/**
 * The checks every mutation shares: are you allowed, is it a real account,
 * and is it yours.
 */
async function target(
  session: StaffSession,
  accountId: string,
): Promise<{ account: StaffAccount } | { refusal: TeamResult }> {
  if (!canManageTeam(session)) return { refusal: FORBIDDEN };
  if (!isUuid(accountId)) return { refusal: NO_SUCH_ACCOUNT };
  if (accountId === session.user.id) return { refusal: SELF };

  const account = await getStaffAccount(accountId, await getDb());
  if (!account) return { refusal: NO_SUCH_ACCOUNT };

  return { account };
}

export async function changeMemberRole(
  session: StaffSession,
  accountId: string,
  rawRole: string,
): Promise<TeamResult> {
  const found = await target(session, accountId);
  if ("refusal" in found) return found.refusal;

  const role: StaffRoleName | undefined = parseStaffRole(rawRole);
  if (!role) {
    return {
      ok: false,
      code: "invalid",
      message: "Choose whether this account is staff or an administrator.",
    };
  }

  const outcome = await setStaffRole(accountId, role, session.user.id);
  if (!outcome.ok) {
    return explain(
      outcome.reason,
      role === "administrator" ? "an administrator" : "staff",
    );
  }

  return {
    ok: true,
    message:
      role === "administrator"
        ? `${found.account.name} is now an administrator.`
        : `${found.account.name} is now staff, and can no longer merge ` +
          "records or manage accounts.",
  };
}

export async function setMemberAccess(
  session: StaffSession,
  accountId: string,
  disabled: boolean,
): Promise<TeamResult> {
  const found = await target(session, accountId);
  if ("refusal" in found) return found.refusal;

  const outcome = await setStaffAccess(accountId, disabled, session.user.id);
  if (!outcome.ok) {
    return explain(outcome.reason, disabled ? "without access" : "active");
  }

  return {
    ok: true,
    message: disabled
      ? `${found.account.name} can no longer sign in, and any session they ` +
        "had open has ended. Their notes and history stay where they are."
      : `${found.account.name} can sign in again.`,
  };
}

/**
 * A fresh temporary password, returned once.
 *
 * The caller must not put it in a URL or a log. `team-actions.ts` explains
 * how it reaches the screen without doing either.
 */
export async function resetMemberPassword(
  session: StaffSession,
  accountId: string,
): Promise<TeamResultWithPassword> {
  const found = await target(session, accountId);
  if ("refusal" in found) return found.refusal;

  const outcome = await issueTemporaryPassword(accountId, session.user.id);
  if (!outcome.ok) return explain(outcome.reason, "unchanged");

  return {
    ok: true,
    accountId,
    accountName: found.account.name,
    password: outcome.password,
    message:
      `A new password for ${found.account.name}. Any session they had open ` +
      "has ended, and they will have to choose their own password when they " +
      "sign in.",
  };
}

/**
 * Overwrites a former colleague's name and email, permanently.
 *
 * The retention side of the brief: this is what the centre does when
 * somebody who used to work here asks for their details to be removed. The
 * account row survives, because the notes and audit entries attached to it
 * have to stay attributable to *somebody*, even if that somebody is now
 * anonymous. See 0004_staff_accounts_are_not_deletable.sql.
 */
export async function eraseMember(
  session: StaffSession,
  accountId: string,
  confirmed: boolean,
): Promise<TeamResult> {
  const found = await target(session, accountId);
  if ("refusal" in found) return found.refusal;

  if (!confirmed) {
    return {
      ok: false,
      code: "invalid",
      message:
        "Nothing was erased — tick the confirmation. This one cannot be " +
        "undone.",
    };
  }

  const outcome = await anonymiseStaffAccount(accountId, session.user.id);
  if (!outcome.ok) return explain(outcome.reason, "already erased");

  return {
    ok: true,
    message:
      "Their name and email address have been overwritten. The account is " +
      "kept, with no identity attached, so that the notes and history they " +
      "left stay attributable to one person.",
  };
}
