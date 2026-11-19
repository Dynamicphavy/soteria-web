import test from "node:test";
import assert from "node:assert/strict";
import {
  decideMatch,
  matchReason,
  normalizeEmail,
  normalizeName,
  normalizePhone,
  orderPair,
  type PatientCandidate,
} from "./identity";

/* ------------------------------------------------------------------ */
/* Phone normalisation                                                 */
/* ------------------------------------------------------------------ */

test("normalizePhone accepts the formats people actually type", () => {
  const expected = "+2348033941875";
  for (const input of [
    "08033941875",
    "0803 394 1875",
    "0803-394-1875",
    "+2348033941875",
    "+234 803 394 1875",
    "2348033941875",
    "234 803 394 1875",
    "8033941875",
    "(080) 3394-1875",
    "  08033941875  ",
  ]) {
    assert.equal(normalizePhone(input), expected, `failed on ${input}`);
  }
});

test("normalizePhone handles all Nigerian mobile prefixes", () => {
  assert.equal(normalizePhone("07087013129"), "+2347087013129");
  assert.equal(normalizePhone("08123456789"), "+2348123456789");
  assert.equal(normalizePhone("09012345678"), "+2349012345678");
  assert.equal(normalizePhone("09112345678"), "+2349112345678");
});

test("normalizePhone returns null rather than guessing", () => {
  for (const input of [
    "",
    "   ",
    null,
    undefined,
    "0803394187", // one digit short
    "080339418750", // one digit too long
    "06033941875", // 6 is not a mobile prefix
    "+4478912345678", // not Nigerian — we do not parse the world
    "not a phone",
    "+",
  ]) {
    assert.equal(normalizePhone(input), null, `should reject ${input}`);
  }
});

test("normalizePhone is idempotent", () => {
  const once = normalizePhone("0803 394 1875");
  assert.equal(normalizePhone(once), once);
});

/* ------------------------------------------------------------------ */
/* Email normalisation                                                 */
/* ------------------------------------------------------------------ */

test("normalizeEmail lower-cases and trims", () => {
  assert.equal(normalizeEmail("  Ada@Example.COM "), "ada@example.com");
});

test("normalizeEmail does NOT strip gmail dots or plus-tags", () => {
  // Deliberate: a false merge joins two people's medical contact records.
  assert.equal(normalizeEmail("a.b@gmail.com"), "a.b@gmail.com");
  assert.equal(normalizeEmail("ada+scan@gmail.com"), "ada+scan@gmail.com");
});

test("normalizeEmail rejects anything without an @", () => {
  for (const input of ["", "   ", null, undefined, "ada", "ada.example.com"]) {
    assert.equal(normalizeEmail(input), null, `should reject ${input}`);
  }
});

/* ------------------------------------------------------------------ */
/* Name normalisation                                                  */
/* ------------------------------------------------------------------ */

test("normalizeName collapses whitespace", () => {
  assert.equal(normalizeName("  Ada   Ogunlesi \n"), "Ada Ogunlesi");
  assert.equal(normalizeName(null), "");
});

/* ------------------------------------------------------------------ */
/* Matching                                                            */
/* ------------------------------------------------------------------ */

const PHONE = "+2348033941875";
const OTHER_PHONE = "+2347087013129";
const EMAIL = "ada@example.com";
const OTHER_EMAIL = "tunde@example.com";

const patient = (
  id: string,
  phone: string | null,
  email: string | null,
): PatientCandidate => ({
  id,
  phoneNormalized: phone,
  emailNormalized: email,
});

test("no identifiers at all means a new record", () => {
  const decision = decideMatch(
    { phoneNormalized: null, emailNormalized: null },
    [patient("p1", PHONE, EMAIL)],
  );
  assert.equal(decision.kind, "create");
});

test("no candidates means a new record", () => {
  const decision = decideMatch(
    { phoneNormalized: PHONE, emailNormalized: EMAIL },
    [],
  );
  assert.equal(decision.kind, "create");
});

test("a single phone match links to it", () => {
  const decision = decideMatch(
    { phoneNormalized: PHONE, emailNormalized: null },
    [patient("p1", PHONE, null)],
  );
  assert.deepEqual(decision, {
    kind: "link",
    patientId: "p1",
    matchedOn: ["phone"],
    duplicatesOf: [],
  });
});

test("a single email match links to it", () => {
  const decision = decideMatch(
    { phoneNormalized: null, emailNormalized: EMAIL },
    [patient("p1", OTHER_PHONE, EMAIL)],
  );
  assert.deepEqual(decision, {
    kind: "link",
    patientId: "p1",
    matchedOn: ["email"],
    duplicatesOf: [],
  });
});

test("a candidate that matches neither identifier is ignored", () => {
  const decision = decideMatch(
    { phoneNormalized: PHONE, emailNormalized: EMAIL },
    [patient("p1", OTHER_PHONE, OTHER_EMAIL)],
  );
  assert.equal(decision.kind, "create");
});

test("phone beats a conflicting email match", () => {
  const decision = decideMatch(
    { phoneNormalized: PHONE, emailNormalized: EMAIL },
    [
      patient("p-email", OTHER_PHONE, EMAIL),
      patient("p-phone", PHONE, OTHER_EMAIL),
    ],
  );
  assert.equal(decision.kind, "link");
  if (decision.kind !== "link") return;
  assert.equal(decision.patientId, "p-phone");
  assert.deepEqual(decision.matchedOn, ["phone"]);
  assert.deepEqual(decision.duplicatesOf, [
    { patientId: "p-email", matchedOn: ["email"] },
  ]);
});

test("a patient matching both identifiers beats one matching only phone", () => {
  const decision = decideMatch(
    { phoneNormalized: PHONE, emailNormalized: EMAIL },
    [patient("p-phone", PHONE, OTHER_EMAIL), patient("p-both", PHONE, EMAIL)],
  );
  assert.equal(decision.kind, "link");
  if (decision.kind !== "link") return;
  assert.equal(decision.patientId, "p-both");
  assert.deepEqual(decision.matchedOn, ["phone", "email"]);
  assert.deepEqual(decision.duplicatesOf, [
    { patientId: "p-phone", matchedOn: ["phone"] },
  ]);
});

test("ambiguity is surfaced, never merged away", () => {
  const decision = decideMatch(
    { phoneNormalized: PHONE, emailNormalized: EMAIL },
    [
      patient("p3", OTHER_PHONE, EMAIL),
      patient("p1", PHONE, OTHER_EMAIL),
      patient("p2", OTHER_PHONE, EMAIL),
    ],
  );
  assert.equal(decision.kind, "link");
  if (decision.kind !== "link") return;
  assert.equal(decision.patientId, "p1");
  // Both of the others are raised for review, in a deterministic order.
  assert.deepEqual(decision.duplicatesOf, [
    { patientId: "p2", matchedOn: ["email"] },
    { patientId: "p3", matchedOn: ["email"] },
  ]);
});

test("a shared email with two different phone numbers is flagged, not linked", () => {
  // Families and workplaces share mailboxes; they do not share mobiles.
  const decision = decideMatch(
    { phoneNormalized: PHONE, emailNormalized: EMAIL },
    [patient("p-household", OTHER_PHONE, EMAIL)],
  );
  assert.deepEqual(decision, {
    kind: "create",
    duplicatesOf: [{ patientId: "p-household", matchedOn: ["email"] }],
  });
});

test("a shared email links when the existing record has no phone at all", () => {
  // The common journey: contact form first (email only), booking later.
  const decision = decideMatch(
    { phoneNormalized: PHONE, emailNormalized: EMAIL },
    [patient("p1", null, EMAIL)],
  );
  assert.deepEqual(decision, {
    kind: "link",
    patientId: "p1",
    matchedOn: ["email"],
    duplicatesOf: [],
  });
});

test("a shared email links when the submission has no usable phone", () => {
  const decision = decideMatch(
    { phoneNormalized: null, emailNormalized: EMAIL },
    [patient("p1", OTHER_PHONE, EMAIL)],
  );
  assert.equal(decision.kind, "link");
});

test("a matching phone always wins, whatever the email says", () => {
  const decision = decideMatch(
    { phoneNormalized: PHONE, emailNormalized: EMAIL },
    [patient("p1", PHONE, OTHER_EMAIL)],
  );
  assert.equal(decision.kind, "link");
  if (decision.kind !== "link") return;
  assert.equal(decision.patientId, "p1");
});

test("the choice does not depend on candidate ordering", () => {
  const candidates = [
    patient("p-email", OTHER_PHONE, EMAIL),
    patient("p-phone", PHONE, OTHER_EMAIL),
  ];
  const forwards = decideMatch(
    { phoneNormalized: PHONE, emailNormalized: EMAIL },
    candidates,
  );
  const backwards = decideMatch(
    { phoneNormalized: PHONE, emailNormalized: EMAIL },
    [...candidates].reverse(),
  );
  assert.deepEqual(forwards, backwards);
});

/* ------------------------------------------------------------------ */
/* Duplicate-candidate helpers                                         */
/* ------------------------------------------------------------------ */

test("orderPair is stable whichever way round it is given", () => {
  assert.deepEqual(orderPair("b", "a"), ["a", "b"]);
  assert.deepEqual(orderPair("a", "b"), ["a", "b"]);
});

test("matchReason maps the signals to the stored reason", () => {
  assert.equal(matchReason(["phone"]), "phone");
  assert.equal(matchReason(["email"]), "email");
  assert.equal(matchReason(["phone", "email"]), "phone_and_email");
});
