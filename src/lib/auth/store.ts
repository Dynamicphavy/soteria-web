/**
 * Everything that reads or writes a staff account or session.
 *
 * Kept separate from `src/lib/auth/session.ts` (which deals in cookies and
 * `next/headers`) so all of this can be tested against a real database with
 * no request in flight.
 */

import { getDb, type Database, type Queryable } from "../db/client";
import { recordAudit } from "../db/audit";
import {
  hashPassword,
  needsRehash,
  verifyPassword,
} from "./passwords";
import {
  hashSessionToken,
  lockoutState,
  LOCKOUT_WINDOW_MS,
  newSessionToken,
  sessionExpiry,
  sessionState,
  shouldTouch,
  type Lockout,
} from "./session-policy";

export type StaffRole = "administrator" | "staff";

export type StaffUser = {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  mustChangePassword: boolean;
  disabledAt: Date | null;
  lastSignedInAt: Date | null;
};

export type StaffSession = {
  id: string;
  user: StaffUser;
  expiresAt: Date;
};

const USER_COLUMNS = `
  id, email, name, role, must_change_password, disabled_at, last_signed_in_at
`;

type UserRow = {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  must_change_password: boolean;
  disabled_at: Date | null;
  last_signed_in_at: Date | null;
};

function toUser(row: UserRow): StaffUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    mustChangePassword: row.must_change_password,
    disabledAt: row.disabled_at ? new Date(row.disabled_at) : null,
    lastSignedInAt: row.last_signed_in_at
      ? new Date(row.last_signed_in_at)
      : null,
  };
}

export function normalizeStaffEmail(email: string): string {
  return email.trim().toLowerCase();
}

/* ------------------------------------------------------------------ */
/* Accounts                                                           */
/* ------------------------------------------------------------------ */

export type CreateStaffUser = {
  email: string;
  name: string;
  role: StaffRole;
  password: string;
  mustChangePassword?: boolean;
  /** The administrator doing this, for the audit trail. Null when bootstrapping. */
  actorUserId?: string | null;
};

export async function createStaffUser(
  input: CreateStaffUser,
  db?: Database,
): Promise<StaffUser> {
  const database = db ?? (await getDb());
  const email = normalizeStaffEmail(input.email);
  const passwordHash = await hashPassword(input.password);

  return database.transaction(async (tx) => {
    const { rows } = await tx.query<UserRow>(
      `INSERT INTO staff_user
         (email, name, role, password_hash, must_change_password)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${USER_COLUMNS}`,
      [
        email,
        input.name.trim(),
        input.role,
        passwordHash,
        input.mustChangePassword ?? true,
      ],
    );

    const user = toUser(rows[0]);

    await recordAudit(tx, {
      action: "staff.invited",
      actorUserId: input.actorUserId ?? null,
      entityType: "user",
      entityId: user.id,
      // The role is operational detail, not personal detail, so it belongs
      // here. The account's email address does not.
      detail: { role: user.role, bootstrap: !input.actorUserId },
    });

    return user;
  });
}

export async function countStaffUsers(db?: Queryable): Promise<number> {
  const database = db ?? (await getDb());
  const { rows } = await database.query<{ count: string }>(
    "SELECT count(*)::text AS count FROM staff_user",
  );
  return Number(rows[0].count);
}

export async function findStaffUserByEmail(
  email: string,
  db?: Queryable,
): Promise<StaffUser | null> {
  const database = db ?? (await getDb());
  const { rows } = await database.query<UserRow>(
    `SELECT ${USER_COLUMNS} FROM staff_user WHERE lower(email) = $1`,
    [normalizeStaffEmail(email)],
  );
  return rows[0] ? toUser(rows[0]) : null;
}

/* ------------------------------------------------------------------ */
/* Sign-in                                                            */
/* ------------------------------------------------------------------ */

export type SignInResult =
  | { ok: true; token: string; expiresAt: Date; user: StaffUser }
  | { ok: false; reason: "invalid" | "disabled" | "locked"; retryAt?: Date };

/**
 * A hash of a value nobody knows, used to spend the same time on a sign-in
 * attempt for an address that has no account as for one that does. Without
 * it, response time tells an attacker which of your staff emails are real.
 */
const DUMMY_HASH =
  "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAA==";

async function recentFailures(
  db: Queryable,
  email: string,
  now: Date,
): Promise<Date[]> {
  const { rows } = await db.query<{ attempted_at: Date }>(
    `SELECT attempted_at
       FROM staff_sign_in_attempt
      WHERE lower(email) = $1
        AND succeeded = false
        AND attempted_at > $2
      ORDER BY attempted_at DESC
      LIMIT 50`,
    [email, new Date(now.getTime() - LOCKOUT_WINDOW_MS)],
  );
  return rows.map((r) => new Date(r.attempted_at));
}

export async function checkLockout(
  email: string,
  db?: Queryable,
  now: Date = new Date(),
): Promise<Lockout> {
  const database = db ?? (await getDb());
  const failures = await recentFailures(
    database,
    normalizeStaffEmail(email),
    now,
  );
  return lockoutState(failures, now);
}

/**
 * @param at The time of the attempt, passed in rather than left to the
 *           database's `now()` so that lockout behaviour can be tested
 *           against an injected clock.
 */
async function recordAttempt(
  db: Queryable,
  email: string,
  succeeded: boolean,
  at: Date,
): Promise<void> {
  await db.query(
    `INSERT INTO staff_sign_in_attempt (email, succeeded, attempted_at)
     VALUES ($1, $2, $3)`,
    [email, succeeded, at],
  );

  // Opportunistic pruning. These rows exist only to throttle; keeping a
  // permanent log of who mistyped their password would be its own small
  // privacy problem.
  if (Math.random() < 0.05) {
    await db.query(
      "DELETE FROM staff_sign_in_attempt WHERE attempted_at < now() - interval '1 day'",
    );
  }
}

/**
 * Verifies a password and opens a session.
 *
 * Returns the session token for the caller to put in a cookie; the token is
 * never stored anywhere else.
 */
export async function signIn(
  rawEmail: string,
  password: string,
  db?: Database,
  now: Date = new Date(),
): Promise<SignInResult> {
  const database = db ?? (await getDb());
  const email = normalizeStaffEmail(rawEmail);

  const lockout = lockoutState(
    await recentFailures(database, email, now),
    now,
  );
  if (lockout.locked) {
    return { ok: false, reason: "locked", retryAt: lockout.retryAt ?? undefined };
  }

  const { rows } = await database.query<UserRow & { password_hash: string }>(
    `SELECT ${USER_COLUMNS}, password_hash
       FROM staff_user WHERE lower(email) = $1`,
    [email],
  );

  const row = rows[0];

  // Always do the scrypt work, even with no such account, so the timing of a
  // failure does not reveal which addresses exist.
  const correct = await verifyPassword(password, row?.password_hash ?? DUMMY_HASH);

  if (!row || !correct) {
    await recordAttempt(database, email, false, now);
    await recordAudit(database, {
      action: "staff.sign_in_failed",
      actorUserId: row?.id ?? null,
      entityType: "user",
      entityId: row?.id,
      detail: { knownAccount: Boolean(row) },
    });
    return { ok: false, reason: "invalid" };
  }

  if (row.disabled_at !== null) {
    await recordAttempt(database, email, false, now);
    await recordAudit(database, {
      action: "staff.sign_in_failed",
      actorUserId: row.id,
      entityType: "user",
      entityId: row.id,
      detail: { reason: "disabled" },
    });
    return { ok: false, reason: "disabled" };
  }

  const user = toUser(row);
  const token = newSessionToken();
  const expiresAt = sessionExpiry(now);

  await database.transaction(async (tx) => {
    // created_at and last_seen_at are set from the same clock as expires_at.
    // Mixing the database's now() with a caller-supplied time gives a session
    // whose timestamps disagree with its own expiry.
    await tx.query(
      `INSERT INTO staff_session
         (user_id, token_hash, created_at, last_seen_at, expires_at)
       VALUES ($1, $2, $3, $3, $4)`,
      [user.id, hashSessionToken(token), now, expiresAt],
    );

    await tx.query(
      "UPDATE staff_user SET last_signed_in_at = $2, updated_at = $2 WHERE id = $1",
      [user.id, now],
    );

    // Raise the stored cost quietly if policy has moved on since this
    // password was set. We have the plaintext in hand exactly once per
    // sign-in, so this is the only chance to do it.
    if (needsRehash(row.password_hash)) {
      await tx.query(
        "UPDATE staff_user SET password_hash = $2, updated_at = now() WHERE id = $1",
        [user.id, await hashPassword(password)],
      );
    }

    await recordAttempt(tx, email, true, now);
    await recordAudit(tx, {
      action: "staff.signed_in",
      actorUserId: user.id,
      entityType: "user",
      entityId: user.id,
      detail: { role: user.role },
    });
  });

  return { ok: true, token, expiresAt, user };
}

/* ------------------------------------------------------------------ */
/* Session lookup                                                     */
/* ------------------------------------------------------------------ */

/**
 * Resolves a cookie token to a session, or null.
 *
 * Expired, idle and revoked sessions are revoked on the spot rather than left
 * to linger, so a stolen cookie stops working the moment it is noticed.
 */
export async function loadSession(
  token: string,
  db?: Database,
  now: Date = new Date(),
): Promise<StaffSession | null> {
  if (!token) return null;

  const database = db ?? (await getDb());

  const { rows } = await database.query<
    UserRow & {
      session_id: string;
      created_at: Date;
      last_seen_at: Date;
      expires_at: Date;
      revoked_at: Date | null;
    }
  >(
    `SELECT s.id AS session_id,
            s.created_at, s.last_seen_at, s.expires_at, s.revoked_at,
            u.id, u.email, u.name, u.role, u.must_change_password,
            u.disabled_at, u.last_signed_in_at
       FROM staff_session s
       JOIN staff_user u ON u.id = s.user_id
      WHERE s.token_hash = $1`,
    [hashSessionToken(token)],
  );

  const row = rows[0];
  if (!row) return null;

  const state = sessionState(
    {
      createdAt: new Date(row.created_at),
      lastSeenAt: new Date(row.last_seen_at),
      expiresAt: new Date(row.expires_at),
      revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
    },
    now,
  );

  if (state !== "active") {
    if (state !== "revoked") await revokeSessionById(row.session_id, database);
    return null;
  }

  // An account disabled mid-session loses it immediately.
  if (row.disabled_at !== null) {
    await revokeSessionById(row.session_id, database);
    return null;
  }

  if (shouldTouch(new Date(row.last_seen_at), now)) {
    await database.query(
      "UPDATE staff_session SET last_seen_at = $2 WHERE id = $1",
      [row.session_id, now],
    );
  }

  return {
    id: row.session_id,
    user: toUser(row),
    expiresAt: new Date(row.expires_at),
  };
}

async function revokeSessionById(
  sessionId: string,
  db: Queryable,
): Promise<void> {
  await db.query(
    "UPDATE staff_session SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL",
    [sessionId],
  );
}

export async function revokeSession(
  token: string,
  db?: Database,
): Promise<void> {
  const database = db ?? (await getDb());
  const { rows } = await database.query<{ id: string; user_id: string }>(
    `UPDATE staff_session SET revoked_at = now()
      WHERE token_hash = $1 AND revoked_at IS NULL
      RETURNING id, user_id`,
    [hashSessionToken(token)],
  );

  if (rows[0]) {
    await recordAudit(database, {
      action: "staff.signed_out",
      actorUserId: rows[0].user_id,
      entityType: "user",
      entityId: rows[0].user_id,
    });
  }
}

/** Ends every session a user has. Used when a password changes. */
export async function revokeAllSessionsFor(
  userId: string,
  db?: Queryable,
  except?: string,
): Promise<void> {
  const database = db ?? (await getDb());
  await database.query(
    `UPDATE staff_session SET revoked_at = now()
      WHERE user_id = $1 AND revoked_at IS NULL
        AND ($2::uuid IS NULL OR id <> $2)`,
    [userId, except ?? null],
  );
}

/* ------------------------------------------------------------------ */
/* Password change                                                    */
/* ------------------------------------------------------------------ */

export type ChangePasswordResult =
  | { ok: true }
  | { ok: false; reason: "wrong-password" | "no-account" };

/**
 * Changes a password, then ends every other session that user has.
 *
 * The current password is required even though the user is already signed in:
 * it is what stops someone at an unattended desk from taking the account.
 */
export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  db?: Database,
  keepSessionId?: string,
): Promise<ChangePasswordResult> {
  const database = db ?? (await getDb());

  const { rows } = await database.query<{ password_hash: string }>(
    "SELECT password_hash FROM staff_user WHERE id = $1",
    [userId],
  );
  if (!rows[0]) return { ok: false, reason: "no-account" };

  if (!(await verifyPassword(currentPassword, rows[0].password_hash))) {
    return { ok: false, reason: "wrong-password" };
  }

  const hash = await hashPassword(newPassword);

  await database.transaction(async (tx) => {
    await tx.query(
      `UPDATE staff_user
          SET password_hash = $2, must_change_password = false, updated_at = now()
        WHERE id = $1`,
      [userId, hash],
    );
    await revokeAllSessionsFor(userId, tx, keepSessionId);
    await recordAudit(tx, {
      action: "staff.password_changed",
      actorUserId: userId,
      entityType: "user",
      entityId: userId,
    });
  });

  return { ok: true };
}
