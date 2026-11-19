import test from "node:test";
import assert from "node:assert/strict";
import {
  canMerge,
  parseReviewParams,
  reviewHref,
} from "./duplicates";
import {
  parseCandidateStatus,
  parseMatchReason,
  suggestSurvivor,
} from "./duplicate-policy";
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

/* ------------------------------------------------------------------ */
/* Who may merge                                                       */
/* ------------------------------------------------------------------ */

test("merging is an administrator's decision", () => {
  // Dismissing a pair touches nothing; merging changes what every other
  // member of staff sees when they look that person up.
  assert.equal(canMerge(session("staff")), false);
  assert.equal(canMerge(session("administrator")), true);
});

/* ------------------------------------------------------------------ */
/* Parsing the query string                                            */
/* ------------------------------------------------------------------ */

test("review filters are narrowed to the four known states", () => {
  assert.equal(parseReviewParams({ status: "open" }).status, "open");
  assert.equal(parseReviewParams({ status: "merged" }).status, "merged");
  assert.equal(parseReviewParams({ status: "nonsense" }).status, undefined);
  assert.equal(parseReviewParams({}).status, undefined);
  // Repeated params arrive as arrays.
  assert.equal(
    parseReviewParams({ status: ["dismissed", "open"] }).status,
    "dismissed",
  );
});

test("the page number is clamped rather than trusted", () => {
  assert.equal(parseReviewParams({ page: "3" }).page, 3);
  assert.equal(parseReviewParams({ page: "0" }).page, 1);
  assert.equal(parseReviewParams({ page: "-4" }).page, 1);
  assert.equal(parseReviewParams({ page: "1e9" }).page, 10_000);
  assert.equal(parseReviewParams({ page: "' OR 1=1" }).page, 1);
  assert.equal(parseReviewParams({ page: "2.7" }).page, 2);
});

test("parse helpers reject anything not on the list", () => {
  assert.equal(parseCandidateStatus("superseded"), "superseded");
  assert.equal(parseCandidateStatus("deleted"), undefined);
  assert.equal(parseMatchReason("phone_and_email"), "phone_and_email");
  assert.equal(parseMatchReason("name"), undefined);
});

/* ------------------------------------------------------------------ */
/* Links                                                               */
/* ------------------------------------------------------------------ */

test("the review URL keeps the filter and drops a page of 1", () => {
  assert.equal(reviewHref({ page: 1 }), "/staff/duplicates");
  assert.equal(
    reviewHref({ status: "merged", page: 1 }),
    "/staff/duplicates?status=merged",
  );
  assert.equal(
    reviewHref({ status: "merged", page: 3 }),
    "/staff/duplicates?status=merged&page=3",
  );
});

test("changing the filter goes back to the first page", () => {
  // Otherwise page 4 of one filter lands on an empty page 4 of another.
  assert.equal(
    reviewHref({ status: "open", page: 4 }, { status: "dismissed", page: null }),
    "/staff/duplicates?status=dismissed",
  );
});

/* ------------------------------------------------------------------ */
/* Which record to keep                                                */
/* ------------------------------------------------------------------ */

const side = (id: string, submissionCount: number, firstSeen: string) => ({
  id,
  submissionCount,
  firstSeenAt: new Date(firstSeen),
});

test("the better-populated record is suggested", () => {
  const a = side("a", 1, "2026-01-01T00:00:00Z");
  const b = side("b", 3, "2026-05-01T00:00:00Z");
  assert.equal(suggestSurvivor(a, b).id, "b");
  assert.equal(suggestSurvivor(b, a).id, "b");
});

test("on a tie, the one we have known longer", () => {
  const a = side("a", 2, "2026-05-01T00:00:00Z");
  const b = side("b", 2, "2026-01-01T00:00:00Z");
  assert.equal(suggestSurvivor(a, b).id, "b");
});

test("the suggestion never depends on argument order", () => {
  // It is rendered as a pre-selected radio button; one that moved between
  // renders would be worse than none.
  const a = side("a", 2, "2026-01-01T00:00:00Z");
  const b = side("b", 2, "2026-01-01T00:00:00Z");
  assert.equal(suggestSurvivor(a, b).id, suggestSurvivor(b, a).id);
});
