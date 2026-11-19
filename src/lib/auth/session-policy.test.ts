import test from "node:test";
import assert from "node:assert/strict";
import {
  ABSOLUTE_TIMEOUT_MS,
  hashSessionToken,
  IDLE_TIMEOUT_MS,
  LOCKOUT_WINDOW_MS,
  lockoutState,
  MAX_FAILED_ATTEMPTS,
  newSessionToken,
  sessionExpiry,
  sessionState,
  shouldTouch,
} from "./session-policy";

const NOW = new Date("2026-11-19T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const ahead = (ms: number) => new Date(NOW.getTime() + ms);

const session = (over: Partial<Parameters<typeof sessionState>[0]> = {}) => ({
  createdAt: ago(60_000),
  lastSeenAt: ago(60_000),
  expiresAt: ahead(ABSOLUTE_TIMEOUT_MS),
  revokedAt: null,
  ...over,
});

/* ------------------------------------------------------------------ */
/* Session state                                                       */
/* ------------------------------------------------------------------ */

test("a fresh, recently used session is active", () => {
  assert.equal(sessionState(session(), NOW), "active");
});

test("a session goes idle after the inactivity window", () => {
  assert.equal(
    sessionState(session({ lastSeenAt: ago(IDLE_TIMEOUT_MS - 1000) }), NOW),
    "active",
  );
  assert.equal(
    sessionState(session({ lastSeenAt: ago(IDLE_TIMEOUT_MS) }), NOW),
    "idle",
  );
});

test("a session expires at its absolute cap however active it has been", () => {
  assert.equal(
    sessionState(session({ lastSeenAt: NOW, expiresAt: ago(1) }), NOW),
    "expired",
  );
});

test("expiry is checked before idleness, so the reason is the real one", () => {
  const state = sessionState(
    session({ lastSeenAt: ago(IDLE_TIMEOUT_MS * 2), expiresAt: ago(1) }),
    NOW,
  );
  assert.equal(state, "expired");
});

test("a revoked session is dead regardless of its timestamps", () => {
  assert.equal(
    sessionState(session({ lastSeenAt: NOW, revokedAt: ago(1000) }), NOW),
    "revoked",
  );
});

test("the absolute cap is twelve hours from sign-in", () => {
  assert.equal(
    sessionExpiry(NOW).getTime() - NOW.getTime(),
    ABSOLUTE_TIMEOUT_MS,
  );
  assert.equal(ABSOLUTE_TIMEOUT_MS, 12 * 60 * 60 * 1000);
  assert.equal(IDLE_TIMEOUT_MS, 30 * 60 * 1000);
});

test("last_seen_at is only written when it is stale", () => {
  assert.equal(shouldTouch(ago(1000), NOW), false);
  assert.equal(shouldTouch(ago(60_000), NOW), true);
});

/* ------------------------------------------------------------------ */
/* Tokens                                                              */
/* ------------------------------------------------------------------ */

test("session tokens are long, random and url-safe", () => {
  const tokens = new Set<string>();
  for (let i = 0; i < 100; i += 1) {
    const token = newSessionToken();
    assert.match(token, /^[A-Za-z0-9_-]+$/);
    // 32 bytes, base64url, unpadded.
    assert.equal(token.length, 43);
    tokens.add(token);
  }
  assert.equal(tokens.size, 100);
});

test("the token hash is stable, and not the token", () => {
  const token = newSessionToken();
  const hash = hashSessionToken(token);
  assert.equal(hashSessionToken(token), hash);
  assert.notEqual(hash, token);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.notEqual(hashSessionToken(newSessionToken()), hash);
});

/* ------------------------------------------------------------------ */
/* Lockout                                                             */
/* ------------------------------------------------------------------ */

test("no failures means no lockout", () => {
  const state = lockoutState([], NOW);
  assert.equal(state.locked, false);
  assert.equal(state.remainingAttempts, MAX_FAILED_ATTEMPTS);
});

test("a few failures count down but do not lock", () => {
  const failures = [ago(1000), ago(2000), ago(3000)];
  const state = lockoutState(failures, NOW);
  assert.equal(state.locked, false);
  assert.equal(state.remainingAttempts, MAX_FAILED_ATTEMPTS - 3);
});

test("enough failures inside the window locks the account", () => {
  const failures = Array.from({ length: MAX_FAILED_ATTEMPTS }, (_, i) =>
    ago((i + 1) * 1000),
  );
  const state = lockoutState(failures, NOW);
  assert.equal(state.locked, true);
  assert.equal(state.remainingAttempts, 0);
  assert.ok(state.retryAt);
});

test("failures older than the window are forgotten", () => {
  const failures = Array.from({ length: MAX_FAILED_ATTEMPTS + 4 }, () =>
    ago(LOCKOUT_WINDOW_MS + 1000),
  );
  assert.equal(lockoutState(failures, NOW).locked, false);
});

test("the lockout window slides off the oldest failure", () => {
  const oldest = ago(LOCKOUT_WINDOW_MS - 60_000);
  const failures = [
    oldest,
    ...Array.from({ length: MAX_FAILED_ATTEMPTS - 1 }, () => ago(1000)),
  ];
  const state = lockoutState(failures, NOW);
  assert.equal(state.locked, true);
  // Unlocks one minute from now: a window's length after the oldest failure.
  assert.equal(
    state.retryAt?.getTime(),
    oldest.getTime() + LOCKOUT_WINDOW_MS,
  );
});
