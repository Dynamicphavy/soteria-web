import test from "node:test";
import assert from "node:assert/strict";
import { MIN_PASSWORD_LENGTH, passwordProblem } from "./password-policy";
import { generateTemporaryPassword } from "./passwords";

test("passwordProblem enforces length before anything else", () => {
  assert.ok(passwordProblem("short"));
  assert.ok(passwordProblem("a".repeat(MIN_PASSWORD_LENGTH - 1)));
  assert.equal(passwordProblem("three unrelated words here"), null);
});

test("passwordProblem rejects the obvious choices", () => {
  for (const bad of [
    "password12345",
    "Password-1234!",
    "soteria-radiodiagnostics",
    "theplacesoteria2026",
    "administrator123",
    "qwertyqwertyqwerty",
    "aaaaaaaaaaaaaaaa",
  ]) {
    assert.ok(passwordProblem(bad), `should reject ${bad}`);
  }
});

test("passwordProblem accepts a long passphrase with no symbols", () => {
  // No composition rules, deliberately: they produce Passw0rd! and sticky notes.
  assert.equal(passwordProblem("purple kettle under the stairs"), null);
});

test("passwordProblem caps the length so scrypt cannot be abused", () => {
  assert.ok(passwordProblem("x".repeat(2000)));
});

test("generated temporary passwords are usable and pass policy", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 50; i += 1) {
    const password = generateTemporaryPassword();
    assert.equal(passwordProblem(password), null, `policy rejected ${password}`);
    assert.match(password, /^[a-z]+(-[a-z]+){3}-\d{4}$/);
    seen.add(password);
  }
  // Not a statistical test, just a smoke check that it is not a constant.
  assert.ok(seen.size > 45, `only ${seen.size} distinct in 50`);
});
