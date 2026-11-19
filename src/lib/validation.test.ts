import assert from "node:assert/strict";
import { test } from "node:test";
import { validateBooking, validateContact, isValidPhone } from "./validation";

/** 2026-11-16 is a Monday. */
const MONDAY = new Date("2026-11-16T10:00:00");

const validBooking = {
  name: "Ada Obi",
  phone: "08033941875",
  email: "ada@example.com",
  service: "mri",
  date: "2026-11-18", // Wednesday
  time: "10:30",
  notes: "",
  referrer: "",
};

test("accepts a well-formed booking", () => {
  assert.deepEqual(validateBooking(validBooking, true, MONDAY), {});
});

test("rejects a booking with no consent", () => {
  const errors = validateBooking(validBooking, false, MONDAY);
  assert.ok(errors.consent, "expected a consent error");
});

test("rejects a short name", () => {
  const errors = validateBooking({ ...validBooking, name: "A" }, true, MONDAY);
  assert.ok(errors.name);
});

test("rejects a date in the past", () => {
  const errors = validateBooking(
    { ...validBooking, date: "2026-11-10" },
    true,
    MONDAY,
  );
  assert.match(errors.date, /future/);
});

test("rejects a Sunday, because the centre is closed", () => {
  // 2026-11-22 is a Sunday.
  const errors = validateBooking(
    { ...validBooking, date: "2026-11-22" },
    true,
    MONDAY,
  );
  assert.match(errors.date, /Sunday/);
});

test("accepts today", () => {
  const errors = validateBooking(
    { ...validBooking, date: "2026-11-16" },
    true,
    MONDAY,
  );
  assert.equal(errors.date, undefined);
});

test("rejects a service that is not one we offer", () => {
  const errors = validateBooking(
    { ...validBooking, service: "x-ray-of-the-soul" },
    true,
    MONDAY,
  );
  assert.ok(errors.service);
});

test("accepts every service we actually offer", () => {
  for (const slug of [
    "mri",
    "ct",
    "ultrasound",
    "musculoskeletal",
    "anatomical-assessment",
  ]) {
    const errors = validateBooking(
      { ...validBooking, service: slug },
      true,
      MONDAY,
    );
    assert.equal(errors.service, undefined, `${slug} should be valid`);
  }
});

test("email is optional on a booking, but validated when given", () => {
  assert.equal(
    validateBooking({ ...validBooking, email: "" }, true, MONDAY).email,
    undefined,
  );
  assert.ok(
    validateBooking({ ...validBooking, email: "not-an-email" }, true, MONDAY)
      .email,
  );
});

test("accepts real Nigerian mobile formats", () => {
  for (const n of [
    "08033941875",
    "080 3394 1875",
    "070-8701-3129",
    "+2348033941875",
    "+234 803 394 1875",
    "07087013129",
    "09012345678",
    "08112345678",
  ]) {
    assert.equal(isValidPhone(n), true, `${n} should be accepted`);
  }
});

test("rejects malformed phone numbers", () => {
  for (const n of ["12345", "", "abcdefghijk", "0803394187", "1234567890123"]) {
    assert.equal(isValidPhone(n), false, `${n} should be rejected`);
  }
});

/* ---------------- contact ---------------- */

const validContact = {
  name: "Dr Okonkwo",
  email: "doc@clinic.ng",
  phone: "08033941875",
  subject: "Referral",
  message: "I would like to refer a patient for an abdominal ultrasound.",
};

test("accepts a well-formed contact message", () => {
  assert.deepEqual(validateContact(validContact), {});
});

test("requires a real email on the contact form", () => {
  assert.ok(validateContact({ ...validContact, email: "nope" }).email);
  assert.ok(validateContact({ ...validContact, email: "" }).email);
});

test("rejects a one-word message", () => {
  assert.ok(validateContact({ ...validContact, message: "hi" }).message);
});

test("phone is optional on the contact form", () => {
  assert.equal(validateContact({ ...validContact, phone: "" }).phone, undefined);
});
