/**
 * When a session is still good, and when sign-in should be throttled.
 *
 * Pure, with the clock injected, so the rules can be tested without waiting
 * twelve hours. Nothing here touches a database or a cookie.
 */

import { randomBytes, createHash } from "node:crypto";

/* ------------------------------------------------------------------ */
/* Timeouts                                                            */
/* ------------------------------------------------------------------ */

/** Signed out after this long with no activity. */
export const IDLE_TIMEOUT_MS = 30 * 60 * 1000;

/**
 * Signed out this long after signing in, however busy the session has been.
 * A shift at a clinic reception is a working day; a session should not
 * outlive one.
 */
export const ABSOLUTE_TIMEOUT_MS = 12 * 60 * 60 * 1000;

/**
 * `last_seen_at` is only written when it is this stale, so a burst of page
 * views is one write rather than thirty.
 */
export const TOUCH_INTERVAL_MS = 60 * 1000;

export type SessionTimestamps = {
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
};

export type SessionState = "active" | "idle" | "expired" | "revoked";

export function sessionState(
  session: SessionTimestamps,
  now: Date = new Date(),
): SessionState {
  if (session.revokedAt !== null) return "revoked";
  if (now >= session.expiresAt) return "expired";
  if (now.getTime() - session.lastSeenAt.getTime() >= IDLE_TIMEOUT_MS) {
    return "idle";
  }
  return "active";
}

/** True when `last_seen_at` is stale enough to be worth a write. */
export function shouldTouch(lastSeenAt: Date, now: Date = new Date()): boolean {
  return now.getTime() - lastSeenAt.getTime() >= TOUCH_INTERVAL_MS;
}

/** The absolute expiry for a session starting now. */
export function sessionExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + ABSOLUTE_TIMEOUT_MS);
}

/* ------------------------------------------------------------------ */
/* Tokens                                                              */
/* ------------------------------------------------------------------ */

export const SESSION_COOKIE = "soteria_staff_session";

/**
 * 256 bits of randomness, base64url so it survives a cookie unescaped.
 *
 * The token itself only ever exists in the cookie. The database stores its
 * hash, so a leaked database backup does not hand over live sessions.
 */
export function newSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/* ------------------------------------------------------------------ */
/* Sign-in throttling                                                  */
/* ------------------------------------------------------------------ */

/** Failures within this window count towards a lockout. */
export const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILED_ATTEMPTS = 8;

export type Lockout = {
  locked: boolean;
  /** When the caller may try again. Null when not locked. */
  retryAt: Date | null;
  remainingAttempts: number;
};

/**
 * Decides whether an email address is locked out of signing in.
 *
 * Keyed on the email that was typed rather than on the IP address: a clinic
 * shares one connection, so locking by IP would let one person with a
 * forgotten password shut out the whole reception desk.
 *
 * @param failures Timestamps of recent failed attempts, newest first.
 */
export function lockoutState(
  failures: readonly Date[],
  now: Date = new Date(),
): Lockout {
  const recent = failures.filter(
    (at) => now.getTime() - at.getTime() < LOCKOUT_WINDOW_MS,
  );

  if (recent.length < MAX_FAILED_ATTEMPTS) {
    return {
      locked: false,
      retryAt: null,
      remainingAttempts: MAX_FAILED_ATTEMPTS - recent.length,
    };
  }

  // The window slides from the oldest failure still counting, so a locked-out
  // account recovers gradually rather than all at once.
  const oldest = recent.reduce((a, b) => (a < b ? a : b));

  return {
    locked: true,
    retryAt: new Date(oldest.getTime() + LOCKOUT_WINDOW_MS),
    remainingAttempts: 0,
  };
}
