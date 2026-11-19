/**
 * What makes an acceptable password.
 *
 * Separate from `passwords.ts` for a mundane but important reason: that file
 * imports `node:crypto`, and the change-password form is a client component.
 * Pulling the hashing code into the browser bundle fails the build — and
 * would be wrong even if it did not.
 *
 * Pure string logic, no I/O, safe on either side of the network.
 */

export const MIN_PASSWORD_LENGTH = 12;


/**
 * Length first, and no composition rules.
 *
 * Forced symbol-and-digit rules push people towards `Passw0rd!` and sticky
 * notes on monitors. A long passphrase is both stronger and likelier to be
 * remembered. The blocklist catches the handful of choices that defeat any
 * length requirement.
 */
const OBVIOUS = [
  "password",
  "passphrase",
  "soteria",
  "theplacesoteria",
  "radiodiagnostics",
  "osogbo",
  "qwerty",
  "letmein",
  "welcome",
  "administrator",
  "123456789",
];

export function passwordProblem(password: string): string | null {
  const value = password.normalize("NFKC");

  if (value.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters. A short phrase you will remember is ideal.`;
  }

  if (value.length > 1024) {
    // An upper bound purely so nobody can make the server do scrypt on a
    // megabyte of input.
    return "That is too long — keep it under 1024 characters.";
  }

  const flattened = value.toLowerCase().replace(/[^a-z0-9]/g, "");

  if (OBVIOUS.some((word) => flattened.includes(word))) {
    return "That contains something too easy to guess. Please choose a different phrase.";
  }

  if (/^(.)\1+$/.test(value.trim())) {
    return "Please choose something less repetitive.";
  }

  return null;
}
