import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, needsRehash, verifyPassword } from "./passwords";

test("a password verifies against its own hash", async () => {
  const hash = await hashPassword("correct horse battery staple");
  assert.equal(await verifyPassword("correct horse battery staple", hash), true);
});

test("a wrong password does not verify", async () => {
  const hash = await hashPassword("correct horse battery staple");
  assert.equal(await verifyPassword("Correct horse battery staple", hash), false);
  assert.equal(await verifyPassword("", hash), false);
  assert.equal(await verifyPassword("correct horse battery stapl", hash), false);
});

test("the stored hash contains no trace of the password", async () => {
  const hash = await hashPassword("ilobu-road-osogbo-1875");
  assert.ok(!hash.includes("ilobu"));
  assert.ok(!hash.includes("osogbo"));
  assert.ok(!hash.includes("1875"));
});

test("the same password hashes differently every time", async () => {
  // i.e. the salt is doing its job, so identical passwords are not visibly
  // identical in the database.
  const a = await hashPassword("a shared passphrase here");
  const b = await hashPassword("a shared passphrase here");
  assert.notEqual(a, b);
  assert.equal(await verifyPassword("a shared passphrase here", a), true);
  assert.equal(await verifyPassword("a shared passphrase here", b), true);
});

test("the hash records its own parameters", async () => {
  const hash = await hashPassword("a passphrase for testing");
  const [scheme, N, r, p] = hash.split("$");
  assert.equal(scheme, "scrypt");
  assert.equal(N, "16384");
  assert.equal(r, "8");
  assert.equal(p, "1");
});

test("unicode passwords are normalised, so the same keystrokes work twice", async () => {
  // "é" composed vs decomposed. A Mac and a Windows keyboard can produce
  // different bytes for what the user sees as one character.
  const composed = "café passphrase x";
  const decomposed = "café passphrase x";
  const hash = await hashPassword(composed);
  assert.equal(await verifyPassword(decomposed, hash), true);
});

test("a malformed stored hash returns false rather than throwing", async () => {
  for (const bad of [
    "",
    "not-a-hash",
    "scrypt$16384$8$1$onlyfiveparts",
    "bcrypt$16384$8$1$c2FsdA==$aGFzaA==",
    "scrypt$abc$8$1$c2FsdA==$aGFzaA==",
    // Absurd cost, which would otherwise hang the sign-in page.
    "scrypt$999999999$8$1$c2FsdA==$aGFzaA==",
  ]) {
    assert.equal(await verifyPassword("anything", bad), false, `on: ${bad}`);
  }
});

test("needsRehash spots hashes below current policy", async () => {
  assert.equal(needsRehash(await hashPassword("a current passphrase")), false);
  assert.equal(needsRehash("scrypt$1024$8$1$c2FsdA==$aGFzaA=="), true);
  assert.equal(needsRehash("rubbish"), true);
});
