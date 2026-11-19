import test from "node:test";
import assert from "node:assert/strict";
import { canEditNote, isUuid } from "./record";
import type { StaffSession } from "../auth/store";

const session = (id: string, role: "staff" | "administrator"): StaffSession => ({
  id: "session-1",
  expiresAt: new Date("2026-11-20T00:00:00Z"),
  user: {
    id,
    email: `${id}@theplacesoteria.org`,
    name: id,
    role,
    mustChangePassword: false,
    disabledAt: null,
    lastSignedInAt: null,
  },
});

const ada = session("ada", "staff");
const bola = session("bola", "staff");
const admin = session("tunde", "administrator");

test("staff can edit their own notes", () => {
  assert.equal(canEditNote(ada, { authorUserId: "ada" }), true);
});

test("staff cannot rewrite a colleague's note", () => {
  // Everyone can read them — they are shared working notes — but putting
  // words in someone else's mouth is different.
  assert.equal(canEditNote(bola, { authorUserId: "ada" }), false);
});

test("administrators can edit any note", () => {
  assert.equal(canEditNote(admin, { authorUserId: "ada" }), true);
});

test("an orphaned note is not editable by ordinary staff", () => {
  // author_user_id goes null when an account is deleted. Nobody inherits it.
  assert.equal(canEditNote(ada, { authorUserId: null }), false);
  assert.equal(canEditNote(admin, { authorUserId: null }), true);
});

test("isUuid accepts a real id and rejects everything else", () => {
  assert.equal(isUuid("3f2504e0-4f89-41d3-9a0c-0305e82c3301"), true);
  assert.equal(isUuid("3F2504E0-4F89-41D3-9A0C-0305E82C3301"), true);

  for (const bad of [
    "",
    "1",
    "not-a-uuid",
    "3f2504e0-4f89-41d3-9a0c",
    "3f2504e0-4f89-41d3-9a0c-0305e82c3301x",
    "'; DROP TABLE patient; --",
    "../../etc/passwd",
    "00000000-0000-0000-0000-00000000000g",
  ]) {
    assert.equal(isUuid(bad), false, `should reject ${JSON.stringify(bad)}`);
  }
});
