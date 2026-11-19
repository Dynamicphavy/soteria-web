/**
 * The rules about staff accounts that need no database to decide.
 */

import test from "node:test";
import assert from "node:assert/strict";
import {
  accountState,
  emailProblem,
  nameProblem,
  parseAccountState,
  parseStaffRole,
} from "./team-policy";
import { canManageTeam } from "./team";
import type { StaffSession } from "../auth/store";

const session = (role: "staff" | "administrator"): StaffSession => ({
  id: "session-1",
  expiresAt: new Date("2026-11-20T00:00:00Z"),
  user: {
    id: "u1",
    email: "u1@theplacesoteria.org",
    name: "U One",
    role,
    mustChangePassword: false,
    disabledAt: null,
    lastSignedInAt: null,
  },
});

test("only administrators may manage accounts", () => {
  assert.equal(canManageTeam(session("administrator")), true);
  assert.equal(canManageTeam(session("staff")), false);
});

test("a role from a form is one of two words or nothing", () => {
  assert.equal(parseStaffRole("administrator"), "administrator");
  assert.equal(parseStaffRole("staff"), "staff");

  for (const bad of [
    "",
    "Administrator",
    "admin",
    "superuser",
    "staff' OR 1=1",
    null,
    undefined,
  ]) {
    assert.equal(parseStaffRole(bad), undefined, `should reject ${bad}`);
  }
});

test("a state from a URL is one of four words or nothing", () => {
  assert.equal(parseAccountState("erased"), "erased");
  assert.equal(parseAccountState("deleted"), undefined);
});

/* ------------------------------------------------------------------ */

const base = {
  disabledAt: null,
  anonymisedAt: null,
  mustChangePassword: false,
  lastSignedInAt: new Date("2026-11-01T09:00:00Z"),
};

test("an account's state is derived, in the order that matters", () => {
  assert.equal(accountState(base), "active");

  // Never used the password we gave them.
  assert.equal(
    accountState({ ...base, mustChangePassword: true, lastSignedInAt: null }),
    "awaiting_password",
  );

  // Signed in before, and now needs a new password: still in use, not new.
  assert.equal(
    accountState({ ...base, mustChangePassword: true }),
    "active",
  );

  assert.equal(
    accountState({ ...base, disabledAt: new Date("2026-11-10T00:00:00Z") }),
    "disabled",
  );

  // Erased wins over disabled, because it is the more final of the two and
  // the screen has different things to say about it.
  assert.equal(
    accountState({
      ...base,
      disabledAt: new Date("2026-11-10T00:00:00Z"),
      anonymisedAt: new Date("2026-11-12T00:00:00Z"),
    }),
    "erased",
  );
});

/* ------------------------------------------------------------------ */

test("a name validator that does not insult people's names", () => {
  for (const good of [
    "Adébáyọ̀ Ògúnlàdé",
    "Chidinma N'Zeogwu",
    "Mary-Jane Okonkwo",
    "Ṣadé Ìdòwú",
    "Dr. Tunde Manager, MBBS",
  ]) {
    assert.equal(nameProblem(good), null, `should accept ${good}`);
  }

  assert.match(nameProblem("")!, /Enter their name/);
  assert.match(nameProblem("   ")!, /Enter their name/);
  assert.match(nameProblem("a".repeat(121))!, /under 120/);
  assert.match(nameProblem("Ada\u0000Reception")!, /cannot store/);
});

test("an email validator that only refuses what cannot be an address", () => {
  for (const good of [
    "ada@theplacesoteria.org",
    "ada.reception+portal@theplacesoteria.org",
    "a@b.co",
  ]) {
    assert.equal(emailProblem(good), null, `should accept ${good}`);
  }

  assert.match(emailProblem("")!, /Enter their email/);
  assert.match(emailProblem("ada")!, /does not look like/);
  assert.match(emailProblem("ada@localhost")!, /does not look like/);
  assert.match(emailProblem("ada @theplacesoteria.org")!, /does not look like/);
  assert.match(emailProblem(`${"a".repeat(250)}@b.co`)!, /too long/);
});
