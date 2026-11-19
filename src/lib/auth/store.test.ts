/**
 * Sign-in, sessions and password changes, against a real PostgreSQL (PGlite,
 * in memory). The clock is injected, so the timeout behaviour is tested
 * without waiting twelve hours for it.
 */

import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { createPglite, type Database } from "../db/client";
import { migrate } from "../db/migrate";
import {
  ABSOLUTE_TIMEOUT_MS,
  IDLE_TIMEOUT_MS,
  MAX_FAILED_ATTEMPTS,
} from "./session-policy";
import {
  changePassword,
  checkLockout,
  countStaffUsers,
  createStaffUser,
  findStaffUserByEmail,
  loadSession,
  normalizeStaffEmail,
  revokeSession,
  signIn,
} from "./store";

let db: Database;

const PASSWORD = "purple kettle under the stairs";
const NOW = new Date("2026-11-19T09:00:00Z");
const later = (ms: number) => new Date(NOW.getTime() + ms);

before(async () => {
  db = await createPglite();
  await migrate(db, { log: false });
});

after(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.exec(`
    ALTER TABLE audit_event DISABLE TRIGGER audit_event_append_only;
    TRUNCATE staff_sign_in_attempt, staff_session, staff_user, audit_event CASCADE;
    ALTER TABLE audit_event ENABLE TRIGGER audit_event_append_only;
  `);
});

async function makeUser(
  over: Partial<Parameters<typeof createStaffUser>[0]> = {},
) {
  return createStaffUser(
    {
      email: "ada@theplacesoteria.org",
      name: "Ada Receptionist",
      role: "staff",
      password: PASSWORD,
      mustChangePassword: false,
      ...over,
    },
    db,
  );
}

/* ------------------------------------------------------------------ */
/* Accounts                                                           */
/* ------------------------------------------------------------------ */

test("a new account stores a hash, never the password", async () => {
  await makeUser();
  const { rows } = await db.query<{ password_hash: string }>(
    "SELECT password_hash FROM staff_user",
  );
  assert.ok(rows[0].password_hash.startsWith("scrypt$"));
  assert.ok(!rows[0].password_hash.includes("kettle"));
});

test("email addresses are normalised and unique", async () => {
  await makeUser({ email: "  Ada@TheplaceSoteria.ORG " });
  const found = await findStaffUserByEmail("ADA@theplacesoteria.org", db);
  assert.ok(found);
  assert.equal(found.email, "ada@theplacesoteria.org");

  await assert.rejects(() => makeUser({ email: "Ada@theplacesoteria.org" }));
  assert.equal(await countStaffUsers(db), 1);
});

test("normalizeStaffEmail trims and lower-cases", () => {
  assert.equal(normalizeStaffEmail(" A@B.com "), "a@b.com");
});

/* ------------------------------------------------------------------ */
/* Sign-in                                                            */
/* ------------------------------------------------------------------ */

test("correct credentials open a session", async () => {
  const user = await makeUser();
  const result = await signIn(user.email, PASSWORD, db, NOW);

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.user.id, user.id);
  assert.equal(
    result.expiresAt.getTime() - NOW.getTime(),
    ABSOLUTE_TIMEOUT_MS,
  );

  const session = await loadSession(result.token, db, later(1000));
  assert.ok(session);
  assert.equal(session.user.id, user.id);
});

test("the session token is not stored in the database", async () => {
  const user = await makeUser();
  const result = await signIn(user.email, PASSWORD, db, NOW);
  assert.ok(result.ok);
  if (!result.ok) return;

  const { rows } = await db.query<{ token_hash: string }>(
    "SELECT token_hash FROM staff_session",
  );
  assert.notEqual(rows[0].token_hash, result.token);
  assert.match(rows[0].token_hash, /^[0-9a-f]{64}$/);
});

test("a wrong password is refused and gives nothing away", async () => {
  const user = await makeUser();
  const wrong = await signIn(user.email, "not the password at all", db, NOW);
  const missing = await signIn("nobody@example.com", PASSWORD, db, NOW);

  assert.equal(wrong.ok, false);
  assert.equal(missing.ok, false);
  if (wrong.ok || missing.ok) return;
  // Identical reason for "wrong password" and "no such account", so the
  // response cannot be used to enumerate staff email addresses.
  assert.equal(wrong.reason, "invalid");
  assert.equal(missing.reason, "invalid");
});

test("sign-in is case-insensitive on the email address", async () => {
  await makeUser();
  const result = await signIn("ADA@ThePlaceSoteria.org", PASSWORD, db, NOW);
  assert.equal(result.ok, true);
});

test("a disabled account cannot sign in", async () => {
  const user = await makeUser();
  await db.query("UPDATE staff_user SET disabled_at = now() WHERE id = $1", [
    user.id,
  ]);

  const result = await signIn(user.email, PASSWORD, db, NOW);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.reason, "disabled");
});

test("disabling an account kills its live session on the next request", async () => {
  const user = await makeUser();
  const result = await signIn(user.email, PASSWORD, db, NOW);
  assert.ok(result.ok);
  if (!result.ok) return;

  assert.ok(await loadSession(result.token, db, later(1000)));

  await db.query("UPDATE staff_user SET disabled_at = now() WHERE id = $1", [
    user.id,
  ]);

  assert.equal(await loadSession(result.token, db, later(2000)), null);
});

/* ------------------------------------------------------------------ */
/* Throttling                                                         */
/* ------------------------------------------------------------------ */

test("repeated failures lock the address out", async () => {
  const user = await makeUser();

  for (let i = 0; i < MAX_FAILED_ATTEMPTS; i += 1) {
    const attempt = await signIn(user.email, "wrong wrong wrong", db, NOW);
    assert.equal(attempt.ok, false);
  }

  const locked = await checkLockout(user.email, db, NOW);
  assert.equal(locked.locked, true);

  // Even the correct password is refused while locked out.
  const result = await signIn(user.email, PASSWORD, db, NOW);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.reason, "locked");
});

test("a lockout does not spread to other staff", async () => {
  const ada = await makeUser();
  const tunde = await makeUser({ email: "tunde@theplacesoteria.org" });

  for (let i = 0; i < MAX_FAILED_ATTEMPTS; i += 1) {
    await signIn(ada.email, "wrong wrong wrong", db, NOW);
  }

  // Keyed on the email, not the connection: a clinic shares one IP address,
  // so locking by IP would shut the whole reception desk out.
  const result = await signIn(tunde.email, PASSWORD, db, NOW);
  assert.equal(result.ok, true);
});

test("a successful sign-in is not blocked by old, expired failures", async () => {
  const user = await makeUser();
  for (let i = 0; i < MAX_FAILED_ATTEMPTS; i += 1) {
    await signIn(user.email, "wrong wrong wrong", db, NOW);
  }

  // An hour later the window has passed.
  const result = await signIn(user.email, PASSWORD, db, later(60 * 60 * 1000));
  assert.equal(result.ok, true);
});

/* ------------------------------------------------------------------ */
/* Session lifetime                                                   */
/* ------------------------------------------------------------------ */

test("a session dies after the idle timeout", async () => {
  const user = await makeUser();
  const result = await signIn(user.email, PASSWORD, db, NOW);
  assert.ok(result.ok);
  if (!result.ok) return;

  // A second, untouched session, because merely looking at a session
  // refreshes it — so checking "still alive" then "now dead" on the same
  // token would prove nothing.
  const abandoned = await signIn(user.email, PASSWORD, db, NOW);
  assert.ok(abandoned.ok);
  if (!abandoned.ok) return;

  assert.ok(
    await loadSession(result.token, db, later(IDLE_TIMEOUT_MS - 1000)),
    "should survive just inside the idle window",
  );
  assert.equal(
    await loadSession(abandoned.token, db, later(IDLE_TIMEOUT_MS + 1000)),
    null,
    "should be gone just outside it",
  );
});

test("using a session keeps it alive", async () => {
  const user = await makeUser();
  const result = await signIn(user.email, PASSWORD, db, NOW);
  assert.ok(result.ok);
  if (!result.ok) return;

  // Touch it every twenty minutes for two hours.
  for (let minute = 20; minute <= 120; minute += 20) {
    const session = await loadSession(
      result.token,
      db,
      later(minute * 60 * 1000),
    );
    assert.ok(session, `session died at minute ${minute}`);
  }
});

test("a session still dies at its absolute cap, however busy it was", async () => {
  const user = await makeUser();
  const result = await signIn(user.email, PASSWORD, db, NOW);
  assert.ok(result.ok);
  if (!result.ok) return;

  // Kept warm right up to the cap…
  for (let minute = 20; minute < 12 * 60; minute += 20) {
    assert.ok(await loadSession(result.token, db, later(minute * 60 * 1000)));
  }
  // …and then gone anyway.
  assert.equal(
    await loadSession(result.token, db, later(ABSOLUTE_TIMEOUT_MS + 1000)),
    null,
  );
});

test("an expired session is revoked, not just ignored", async () => {
  const user = await makeUser();
  const result = await signIn(user.email, PASSWORD, db, NOW);
  assert.ok(result.ok);
  if (!result.ok) return;

  await loadSession(result.token, db, later(ABSOLUTE_TIMEOUT_MS + 1000));

  const { rows } = await db.query<{ revoked_at: Date | null }>(
    "SELECT revoked_at FROM staff_session",
  );
  assert.ok(rows[0].revoked_at, "should have been revoked on discovery");
});

test("signing out invalidates the token immediately", async () => {
  const user = await makeUser();
  const result = await signIn(user.email, PASSWORD, db, NOW);
  assert.ok(result.ok);
  if (!result.ok) return;

  await revokeSession(result.token, db);
  assert.equal(await loadSession(result.token, db, later(1000)), null);
});

test("an unknown or empty token resolves to nothing", async () => {
  assert.equal(await loadSession("", db, NOW), null);
  assert.equal(await loadSession("not-a-real-token", db, NOW), null);
});

/* ------------------------------------------------------------------ */
/* Password change                                                    */
/* ------------------------------------------------------------------ */

const NEW_PASSWORD = "nine amber lanterns in a row";

test("changing a password requires the current one", async () => {
  const user = await makeUser();
  const wrong = await changePassword(user.id, "wrong wrong wrong", NEW_PASSWORD, db);
  assert.equal(wrong.ok, false);
  if (wrong.ok) return;
  assert.equal(wrong.reason, "wrong-password");

  // The old password still works, i.e. nothing was half-changed.
  assert.equal((await signIn(user.email, PASSWORD, db, NOW)).ok, true);
});

test("changing a password replaces it and clears the forced-change flag", async () => {
  const user = await makeUser({ mustChangePassword: true });
  const result = await changePassword(user.id, PASSWORD, NEW_PASSWORD, db);
  assert.equal(result.ok, true);

  assert.equal((await signIn(user.email, PASSWORD, db, NOW)).ok, false);
  const signedIn = await signIn(user.email, NEW_PASSWORD, db, NOW);
  assert.equal(signedIn.ok, true);
  if (!signedIn.ok) return;
  assert.equal(signedIn.user.mustChangePassword, false);
});

test("changing a password signs out every other session", async () => {
  const user = await makeUser();
  const desk = await signIn(user.email, PASSWORD, db, NOW);
  const laptop = await signIn(user.email, PASSWORD, db, NOW);
  assert.ok(desk.ok && laptop.ok);
  if (!desk.ok || !laptop.ok) return;

  const current = await loadSession(laptop.token, db, later(1000));
  assert.ok(current);

  await changePassword(user.id, PASSWORD, NEW_PASSWORD, db, current.id);

  // The session doing the changing survives; the other one does not. This is
  // the point: the reason to change a password is often that someone else
  // knows the old one.
  assert.ok(await loadSession(laptop.token, db, later(2000)));
  assert.equal(await loadSession(desk.token, db, later(2000)), null);
});

/* ------------------------------------------------------------------ */
/* Audit                                                              */
/* ------------------------------------------------------------------ */

test("sign-in, failure and sign-out are all audited", async () => {
  const user = await makeUser();
  await signIn(user.email, "wrong wrong wrong", db, NOW);
  const result = await signIn(user.email, PASSWORD, db, NOW);
  assert.ok(result.ok);
  if (!result.ok) return;
  await revokeSession(result.token, db);

  const { rows } = await db.query<{ action: string }>(
    "SELECT action FROM audit_event ORDER BY id",
  );
  assert.deepEqual(rows.map((r) => r.action), [
    "staff.invited",
    "staff.sign_in_failed",
    "staff.signed_in",
    "staff.signed_out",
  ]);
});

test("the audit trail records no email addresses or names", async () => {
  const user = await makeUser();
  await signIn(user.email, "wrong wrong wrong", db, NOW);
  await signIn(user.email, PASSWORD, db, NOW);

  const { rows } = await db.query("SELECT * FROM audit_event");
  const serialised = JSON.stringify(rows);
  for (const leak of ["ada@theplacesoteria.org", "Ada", "Receptionist"]) {
    assert.ok(!serialised.includes(leak), `audit leaked ${leak}`);
  }
  assert.ok(serialised.includes(user.id));
});

test("a failed sign-in for an unknown address records that it was unknown", async () => {
  await signIn("stranger@example.com", PASSWORD, db, NOW);
  const { rows } = await db.query<{ detail: { knownAccount?: boolean } }>(
    "SELECT detail FROM audit_event WHERE action = 'staff.sign_in_failed'",
  );
  assert.equal(rows[0].detail.knownAccount, false);
});
