/**
 * Reading and changing staff accounts.
 *
 * Queries only: nothing here knows who is asking, in the same way
 * `src/lib/db/merge.ts` knows nothing about sessions. `src/lib/staff/team.ts`
 * is the layer that checks permission and audits.
 *
 * Why this is not in `src/lib/auth/store.ts`, which already holds
 * `createStaffUser`: that file is on the sign-in path, imported by every
 * request that resolves a session. Account administration is a handful of
 * screens an administrator visits occasionally, and it reaches for things —
 * note counts, session counts, erasing an identity — that sign-in has no
 * business importing.
 *
 * The one rule that runs through all of it: an account is never deleted.
 * 0004_staff_accounts_are_not_deletable.sql explains why, and every function
 * here takes it as given.
 */

import { getDb, type Database, type Queryable } from "./client";
import { recordAudit } from "./audit";
import { hashPassword, generateTemporaryPassword } from "../auth/passwords";
import { revokeAllSessionsFor, type StaffRole } from "../auth/store";

export type StaffAccount = {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  mustChangePassword: boolean;
  disabledAt: Date | null;
  anonymisedAt: Date | null;
  lastSignedInAt: Date | null;
  createdAt: Date;
  /** Notes this person has written, which is why the account cannot go away. */
  noteCount: number;
  /** Sessions they could still be using right now. */
  activeSessions: number;
};

type AccountRow = {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  must_change_password: boolean;
  disabled_at: Date | null;
  anonymised_at: Date | null;
  last_signed_in_at: Date | null;
  created_at: Date;
  note_count: string | number;
  active_sessions: string | number;
};

function toAccount(row: AccountRow): StaffAccount {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    mustChangePassword: row.must_change_password,
    disabledAt: row.disabled_at ? new Date(row.disabled_at) : null,
    anonymisedAt: row.anonymised_at ? new Date(row.anonymised_at) : null,
    lastSignedInAt: row.last_signed_in_at
      ? new Date(row.last_signed_in_at)
      : null,
    createdAt: new Date(row.created_at),
    noteCount: Number(row.note_count),
    activeSessions: Number(row.active_sessions),
  };
}

const ACCOUNT_SELECT = `
  SELECT u.id, u.email, u.name, u.role, u.must_change_password,
         u.disabled_at, u.anonymised_at, u.last_signed_in_at, u.created_at,
         COALESCE(n.note_count, 0)      AS note_count,
         COALESCE(s.active_sessions, 0) AS active_sessions
    FROM staff_user u
    LEFT JOIN LATERAL (
      SELECT count(*) AS note_count
        FROM patient_note pn
       WHERE pn.author_user_id = u.id
         AND pn.deleted_at IS NULL
    ) n ON true
    LEFT JOIN LATERAL (
      SELECT count(*) AS active_sessions
        FROM staff_session ss
       WHERE ss.user_id = u.id
         AND ss.revoked_at IS NULL
         AND ss.expires_at > now()
    ) s ON true
`;

/**
 * Every account, in the order the screen wants them.
 *
 * Small by nature — a diagnostic centre has staff, not users — so there is no
 * paging and no filter. If this list ever needs either, something has gone
 * wrong with who has access.
 *
 * Accounts with access first, administrators before staff within that, then
 * by name. The people who can act are the ones an administrator is usually
 * looking for; the former colleagues are a tail.
 */
export async function listStaffAccounts(
  db?: Queryable,
): Promise<StaffAccount[]> {
  const database = db ?? (await getDb());
  const { rows } = await database.query<AccountRow>(
    `${ACCOUNT_SELECT}
      ORDER BY (u.disabled_at IS NULL) DESC,
               (u.role = 'administrator') DESC,
               lower(u.name) ASC`,
  );
  return rows.map(toAccount);
}

export async function getStaffAccount(
  userId: string,
  db?: Queryable,
): Promise<StaffAccount | null> {
  const database = db ?? (await getDb());
  const { rows } = await database.query<AccountRow>(
    `${ACCOUNT_SELECT} WHERE u.id = $1`,
    [userId],
  );
  return rows[0] ? toAccount(rows[0]) : null;
}

export async function countActiveAdministrators(
  db?: Queryable,
): Promise<number> {
  const database = db ?? (await getDb());
  const { rows } = await database.query<{ count: string }>(
    `SELECT count(*)::text AS count
       FROM staff_user
      WHERE role = 'administrator' AND disabled_at IS NULL`,
  );
  return Number(rows[0].count);
}

/* ------------------------------------------------------------------ */
/* Changing an account                                                 */
/* ------------------------------------------------------------------ */

export type AccountFailure =
  | "unknown"
  /** The account is already in the state being asked for. */
  | "unchanged"
  /** Doing this would leave the centre with no administrator. */
  | "last_administrator"
  /** The account's identity has been erased; it cannot come back. */
  | "erased"
  /** Asked to erase an identity while the account still has access. */
  | "still_active";

export type AccountOutcome =
  | { ok: true }
  | { ok: false; reason: AccountFailure };

type LockedRow = {
  id: string;
  role: StaffRole;
  disabled_at: Date | null;
  anonymised_at: Date | null;
};

async function lockAccount(
  tx: Queryable,
  userId: string,
): Promise<LockedRow | null> {
  const { rows } = await tx.query<LockedRow>(
    `SELECT id, role, disabled_at, anonymised_at
       FROM staff_user WHERE id = $1 FOR UPDATE`,
    [userId],
  );
  return rows[0] ?? null;
}

/**
 * Locks every administrator who still has access, and returns their ids.
 *
 * This is the lock that makes "do not remove the last administrator" safe to
 * enforce in application code. Reading the count and then writing would let
 * two administrators demote each other in the same instant and both pass the
 * check; taking a row lock on all of them first means the second transaction
 * waits, then re-reads the set and sees that only one is left.
 *
 * The trigger in 0006 enforces the same rule for anything that does not come
 * through here.
 */
async function lockActiveAdministrators(tx: Queryable): Promise<string[]> {
  const { rows } = await tx.query<{ id: string }>(
    `SELECT id FROM staff_user
      WHERE role = 'administrator' AND disabled_at IS NULL
      ORDER BY id
        FOR UPDATE`,
  );
  return rows.map((r) => r.id);
}

export async function setStaffRole(
  userId: string,
  role: StaffRole,
  actorUserId: string,
  db?: Database,
): Promise<AccountOutcome> {
  const database = db ?? (await getDb());

  return database.transaction(async (tx) => {
    // Administrators first, then the target: the same order everywhere, so
    // two of these running at once queue up instead of deadlocking.
    const admins = await lockActiveAdministrators(tx);
    const row = await lockAccount(tx, userId);

    if (!row) return { ok: false, reason: "unknown" };
    if (row.anonymised_at) return { ok: false, reason: "erased" };
    if (row.role === role) return { ok: false, reason: "unchanged" };

    if (
      role !== "administrator" &&
      admins.length === 1 &&
      admins[0] === userId
    ) {
      return { ok: false, reason: "last_administrator" };
    }

    await tx.query(
      "UPDATE staff_user SET role = $2, updated_at = now() WHERE id = $1",
      [userId, role],
    );

    await recordAudit(tx, {
      action: "staff.role_changed",
      actorUserId,
      entityType: "user",
      entityId: userId,
      detail: { from: row.role, to: role, self: actorUserId === userId },
    });

    return { ok: true };
  });
}

/**
 * Takes access away, or gives it back.
 *
 * Disabling revokes every session the account has, so it stops working on the
 * next request rather than whenever the cookie happens to expire. `loadSession`
 * checks `disabled_at` as well, which is the belt to this braces: an account
 * disabled while a page is open loses the session it is holding either way.
 */
export async function setStaffAccess(
  userId: string,
  disabled: boolean,
  actorUserId: string,
  db?: Database,
): Promise<AccountOutcome> {
  const database = db ?? (await getDb());

  return database.transaction(async (tx) => {
    const admins = await lockActiveAdministrators(tx);
    const row = await lockAccount(tx, userId);

    if (!row) return { ok: false, reason: "unknown" };
    if (Boolean(row.disabled_at) === disabled) {
      return { ok: false, reason: "unchanged" };
    }
    // An erased account has no name and no working address. Switching access
    // back on would leave a usable account belonging to nobody.
    if (row.anonymised_at) return { ok: false, reason: "erased" };

    if (disabled && admins.length === 1 && admins[0] === userId) {
      return { ok: false, reason: "last_administrator" };
    }

    await tx.query(
      `UPDATE staff_user
          SET disabled_at = $2, updated_at = now()
        WHERE id = $1`,
      [userId, disabled ? new Date() : null],
    );

    if (disabled) await revokeAllSessionsFor(userId, tx);

    await recordAudit(tx, {
      action: disabled ? "staff.disabled" : "staff.enabled",
      actorUserId,
      entityType: "user",
      entityId: userId,
      detail: { role: row.role, sessionsEnded: disabled },
    });

    return { ok: true };
  });
}

/* ------------------------------------------------------------------ */
/* Issuing a password                                                  */
/* ------------------------------------------------------------------ */

export type IssuedPassword =
  | { ok: true; password: string }
  | { ok: false; reason: AccountFailure };

/**
 * Generates a new temporary password and returns it to the caller — once.
 *
 * The password is generated here, not typed by an administrator, for the
 * reason `scripts/staff-create.ts` gives: one somebody chooses on a
 * colleague's behalf is one they have also chosen for themselves somewhere.
 * It is hashed before it is stored and the plaintext is returned to the
 * caller and nowhere else — not into the audit trail, not into a column, not
 * into a URL.
 *
 * Every session the account has is ended at the same time. The usual reason
 * for issuing a password is that somebody has lost control of the old one,
 * and leaving a live session open would make the reset decorative.
 */
export async function issueTemporaryPassword(
  userId: string,
  actorUserId: string,
  db?: Database,
): Promise<IssuedPassword> {
  const database = db ?? (await getDb());
  const password = generateTemporaryPassword();
  const passwordHash = await hashPassword(password);

  return database.transaction(async (tx) => {
    const row = await lockAccount(tx, userId);
    if (!row) return { ok: false, reason: "unknown" };
    if (row.anonymised_at) return { ok: false, reason: "erased" };

    await tx.query(
      `UPDATE staff_user
          SET password_hash = $2,
              must_change_password = true,
              updated_at = now()
        WHERE id = $1`,
      [userId, passwordHash],
    );

    await revokeAllSessionsFor(userId, tx);

    await recordAudit(tx, {
      action: "staff.password_issued",
      actorUserId,
      entityType: "user",
      entityId: userId,
      detail: { self: actorUserId === userId },
    });

    return { ok: true, password };
  });
}

/* ------------------------------------------------------------------ */
/* Erasing a former colleague's identity                               */
/* ------------------------------------------------------------------ */

/** What replaces a name once it has been erased. */
export const ERASED_NAME = "Former member of staff";

/**
 * Overwrites a disabled account's name and email in place.
 *
 * This is the operation 0004 describes, and it is the portal's answer to "a
 * former employee has asked us to remove their details". The row stays, so
 * every note and audit entry stays attributable to one person who is now
 * anonymous. Deleting it would scatter that attribution across null columns
 * instead, which is less useful and no more private.
 *
 * It cannot be undone, and it is refused on an account that still has
 * access: erasing a colleague who is still working here would be a mistake
 * the portal should not make easy.
 *
 * The email is replaced with a unique address at `.invalid`, which RFC 2606
 * reserves precisely so that it can never resolve. It has to be unique
 * because `staff_user_email_idx` says so, and it has to be unusable because
 * it is now attached to a row nobody should be able to sign in as.
 */
export async function anonymiseStaffAccount(
  userId: string,
  actorUserId: string,
  db?: Database,
): Promise<AccountOutcome> {
  const database = db ?? (await getDb());
  // A hash of a password nobody generated, so the row cannot be signed in to
  // even if the address were somehow reachable.
  const unusable = await hashPassword(generateTemporaryPassword());

  return database.transaction(async (tx) => {
    const row = await lockAccount(tx, userId);
    if (!row) return { ok: false, reason: "unknown" };
    if (row.anonymised_at) return { ok: false, reason: "unchanged" };
    if (!row.disabled_at) return { ok: false, reason: "still_active" };

    await tx.query(
      `UPDATE staff_user
          SET name = $2,
              email = 'erased-' || left(replace(id::text, '-', ''), 12)
                      || '@erased.invalid',
              password_hash = $3,
              must_change_password = true,
              anonymised_at = now(),
              updated_at = now()
        WHERE id = $1`,
      [userId, ERASED_NAME, unusable],
    );

    await revokeAllSessionsFor(userId, tx);

    await recordAudit(tx, {
      action: "staff.anonymised",
      actorUserId,
      entityType: "user",
      entityId: userId,
      // The id is the whole point of recording this: it is how we can later
      // show that the erasure happened and when, without holding on to the
      // identity it erased.
      detail: { role: row.role },
    });

    return { ok: true };
  });
}
