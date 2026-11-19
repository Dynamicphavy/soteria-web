import test from "node:test";
import assert from "node:assert/strict";
import { MAX_NOTE_LENGTH, noteProblem } from "./note-policy";

test("a normal note is accepted", () => {
  assert.equal(noteProblem("Rang back, happy to come Thursday morning."), null);
});

test("an empty note is rejected", () => {
  for (const empty of ["", "   ", "\n\t "]) {
    assert.ok(noteProblem(empty), `should reject ${JSON.stringify(empty)}`);
  }
});

test("a note at the limit is accepted and one over it is not", () => {
  assert.equal(noteProblem("x".repeat(MAX_NOTE_LENGTH)), null);
  assert.ok(noteProblem("x".repeat(MAX_NOTE_LENGTH + 1)));
});

test("length is measured after trimming", () => {
  // Trailing whitespace should not be what tips a note over the limit.
  assert.equal(noteProblem(`${"x".repeat(MAX_NOTE_LENGTH)}      `), null);
});
