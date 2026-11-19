import test from "node:test";
import assert from "node:assert/strict";
import { hasRole, isSafeNext, safeNext, signInPath } from "./guards";

test("administrators satisfy both roles; staff satisfy only their own", () => {
  assert.equal(hasRole("administrator", "administrator"), true);
  assert.equal(hasRole("administrator", "staff"), true);
  assert.equal(hasRole("staff", "staff"), true);
  assert.equal(hasRole("staff", "administrator"), false);
});

test("isSafeNext accepts same-site paths", () => {
  for (const path of [
    "/staff",
    "/staff/patients",
    "/staff/patients/123?tab=notes",
    "/staff/patients#notes",
  ]) {
    assert.equal(isSafeNext(path), true, `should accept ${path}`);
  }
});

test("isSafeNext rejects anything that could leave the site", () => {
  // An open redirect on a staff sign-in page is a ready-made phishing tool:
  // the link is genuinely ours, and it lands on an attacker's copy of it.
  for (const hostile of [
    "https://evil.example/",
    "http://evil.example/",
    "//evil.example/",
    "\\\\evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "evil.example",
    "",
  ]) {
    assert.equal(isSafeNext(hostile), false, `should reject ${hostile}`);
  }
});

test("safeNext falls back rather than trusting a hostile value", () => {
  assert.equal(safeNext("/staff/patients"), "/staff/patients");
  assert.equal(safeNext("https://evil.example/"), "/staff");
  assert.equal(safeNext("//evil.example"), "/staff");
  assert.equal(safeNext(undefined), "/staff");
  assert.equal(safeNext(undefined, "/staff/x"), "/staff/x");
});

test("signInPath only carries a destination it would honour", () => {
  assert.equal(signInPath(), "/staff/sign-in");
  assert.equal(signInPath("https://evil.example/"), "/staff/sign-in");
  assert.equal(
    signInPath("/staff/patients?q=ada"),
    "/staff/sign-in?next=%2Fstaff%2Fpatients%3Fq%3Dada",
  );
});
