/**
 * Pure validation logic, deliberately kept free of `next/headers`, React and
 * any server-only API so it can be unit tested directly (see validation.test.ts).
 */

import { services } from "./site-config";

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Nigerian mobile numbers: 070/080/081/090/091…, with or without +234. */
export const PHONE_RE = /^(\+?234|0)[\s-]?[789][01]\d[\s-]?\d{3}[\s-]?\d{4}$/;

export type Values = Record<string, string>;
export type Errors = Record<string, string>;

export function isValidPhone(input: string) {
  return PHONE_RE.test(input.replace(/[\s-]/g, ""));
}

export function isValidEmail(input: string) {
  return EMAIL_RE.test(input);
}

/**
 * @param today Injected so tests are not time-dependent.
 */
export function validateBooking(
  values: Values,
  consent: boolean,
  today = new Date(),
): Errors {
  const errors: Errors = {};

  if ((values.name ?? "").trim().length < 2) {
    errors.name = "Please enter your full name.";
  }

  if (!isValidPhone(values.phone ?? "")) {
    errors.phone = "Enter a valid Nigerian phone number, e.g. 080 3394 1875.";
  }

  if (values.email && !isValidEmail(values.email)) {
    errors.email = "That email address does not look right.";
  }

  if (!services.some((s) => s.slug === values.service)) {
    errors.service = "Please choose the scan you need.";
  }

  if (!values.date) {
    errors.date = "Please choose a preferred date.";
  } else {
    const chosen = new Date(`${values.date}T00:00:00`);
    const midnight = new Date(today);
    midnight.setHours(0, 0, 0, 0);

    if (Number.isNaN(chosen.getTime())) {
      errors.date = "That date is not valid.";
    } else if (chosen < midnight) {
      errors.date = "Please choose today or a date in the future.";
    } else if (chosen.getDay() === 0) {
      errors.date = "We are closed on Sundays. Please choose another day.";
    }
  }

  if (!consent) {
    errors.consent = "Please confirm we may contact you about this booking.";
  }

  return errors;
}

export function validateContact(values: Values): Errors {
  const errors: Errors = {};

  if ((values.name ?? "").trim().length < 2) {
    errors.name = "Please enter your name.";
  }

  if (!isValidEmail(values.email ?? "")) {
    errors.email = "Please enter a valid email address.";
  }

  if (values.phone && !isValidPhone(values.phone)) {
    errors.phone = "That phone number does not look right.";
  }

  if ((values.message ?? "").trim().length < 10) {
    errors.message = "Please tell us a little more — at least a sentence.";
  }

  return errors;
}
