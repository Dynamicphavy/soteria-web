/**
 * Patient identity resolution.
 *
 * Everything here is pure: no database, no clock, no I/O. That is the point —
 * deciding whether two form submissions came from the same person is the one
 * piece of logic in the staff portal that can quietly corrupt the records, so
 * it is isolated and tested directly (see identity.test.ts).
 *
 * The rules, in short:
 *
 *   • A phone number is the strongest signal we have. People give the clinic
 *     their own mobile number.
 *   • An email address is a reasonable signal, but families and workplaces
 *     share them.
 *   • A name is NOT a signal. "Adebayo Ogunlesi" matching "Adebayo Ogunlesi"
 *     means nothing on its own, and merging on it would be a privacy breach.
 *
 * Nothing is ever merged automatically. When a submission matches more than
 * one existing person, we attach it to the strongest match and raise a
 * duplicate candidate for a human to look at.
 */

/* ------------------------------------------------------------------ */
/* Normalisation                                                       */
/* ------------------------------------------------------------------ */

/**
 * Nigerian mobile numbers to E.164.
 *
 * Accepts the shapes people actually type:
 *   0803 394 1875 · 08033941875 · +2348033941875 · 234 803 394 1875 ·
 *   8033941875 · (080) 3394-1875
 *
 * Returns `null` rather than guessing when the number is not a recognisable
 * Nigerian mobile — a wrong normalisation would merge two strangers.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;

  // Keep digits and a leading plus; discard spaces, dashes, dots, brackets.
  const cleaned = raw.trim().replace(/[^\d+]/g, "");
  if (!cleaned) return null;

  let national: string;

  if (cleaned.startsWith("+234")) {
    national = cleaned.slice(4);
  } else if (cleaned.startsWith("234")) {
    national = cleaned.slice(3);
  } else if (cleaned.startsWith("0")) {
    national = cleaned.slice(1);
  } else if (cleaned.startsWith("+")) {
    // A non-Nigerian international number. We do not pretend to parse the
    // world's numbering plans, so store nothing rather than something wrong.
    return null;
  } else {
    national = cleaned;
  }

  // Nigerian mobile significant numbers are 10 digits and begin 7, 8 or 9.
  if (!/^[789]\d{9}$/.test(national)) return null;

  return `+234${national}`;
}

/**
 * Lower-cased and trimmed, and nothing cleverer than that.
 *
 * In particular we do NOT strip dots or `+tags` from Gmail addresses. Gmail
 * treats `a.b@gmail.com` and `ab@gmail.com` as one mailbox, but most other
 * providers do not, and a false merge here joins two people's records.
 */
export function normalizeEmail(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || !trimmed.includes("@")) return null;
  return trimmed;
}

/** Collapses whitespace and trims. Used for display, never for matching. */
export function normalizeName(raw: string | null | undefined): string {
  return (raw ?? "").trim().replace(/\s+/g, " ");
}

/* ------------------------------------------------------------------ */
/* Matching                                                           */
/* ------------------------------------------------------------------ */

export type MatchKey = "phone" | "email";

/** The minimum a candidate patient row needs for us to reason about it. */
export type PatientCandidate = {
  id: string;
  phoneNormalized: string | null;
  emailNormalized: string | null;
};

export type IdentityInput = {
  phoneNormalized: string | null;
  emailNormalized: string | null;
};

export type DuplicateFlag = { patientId: string; matchedOn: MatchKey[] };

export type MatchDecision =
  | {
      kind: "create";
      /**
       * Existing patients that resemble this one but were judged too weak or
       * too contradictory to link to. Raised against the new record for staff
       * review.
       */
      duplicatesOf: DuplicateFlag[];
    }
  | {
      kind: "link";
      patientId: string;
      /** Why we chose this one. */
      matchedOn: MatchKey[];
      /**
       * Other existing patients that also matched. These are raised as
       * duplicate candidates against `patientId` — never merged.
       */
      duplicatesOf: DuplicateFlag[];
    };

/**
 * Decide what to do with an incoming submission.
 *
 * @param input      Normalised phone/email from the submission.
 * @param candidates Existing patients whose normalised phone or email equals
 *                   one of the input's. The caller fetches these; this
 *                   function does not know how to query.
 */
export function decideMatch(
  input: IdentityInput,
  candidates: readonly PatientCandidate[],
): MatchDecision {
  const { phoneNormalized: phone, emailNormalized: email } = input;

  if (!phone && !email) {
    // Nothing to match on. A name alone never identifies anyone, so this is
    // always a fresh record.
    return { kind: "create", duplicatesOf: [] };
  }

  const graded = candidates.map((c) => {
    const matchedOn: MatchKey[] = [];
    if (phone && c.phoneNormalized === phone) matchedOn.push("phone");
    if (email && c.emailNormalized === email) matchedOn.push("email");

    // A shared email address with two different mobile numbers is more
    // likely two people than one — families and workplaces share mailboxes,
    // but not mobile phones. So this is flagged for review, not linked.
    //
    // Note the deliberate asymmetry: if the existing record has no phone
    // number at all, we DO link. Someone who sends a message through the
    // contact form (email required, phone optional) and later books a scan
    // (phone required) is the single most common journey through this site,
    // and splitting that person in two every time would bury the genuine
    // duplicates in noise.
    const phonesConflict =
      matchedOn.length === 1 &&
      matchedOn[0] === "email" &&
      phone !== null &&
      c.phoneNormalized !== null &&
      c.phoneNormalized !== phone;

    return { patientId: c.id, matchedOn, linkable: !phonesConflict };
  });

  const related = graded.filter((c) => c.matchedOn.length > 0);
  const scored = related.filter((c) => c.linkable);

  if (scored.length === 0) {
    return {
      kind: "create",
      duplicatesOf: related.map(({ patientId, matchedOn }) => ({
        patientId,
        matchedOn,
      })),
    };
  }

  // Strongest first: both signals, then phone, then email. Ties broken by id
  // so the decision is deterministic and testable.
  const rank = (m: MatchKey[]) =>
    m.length === 2 ? 0 : m[0] === "phone" ? 1 : 2;

  scored.sort(
    (a, b) =>
      rank(a.matchedOn) - rank(b.matchedOn) ||
      a.patientId.localeCompare(b.patientId, "en"),
  );

  const [chosen] = scored;

  return {
    kind: "link",
    patientId: chosen.patientId,
    // Everything else that resembled this person — whether it was a weaker
    // match or a contradictory one — goes to staff for review.
    duplicatesOf: related
      .filter((c) => c.patientId !== chosen.patientId)
      .map(({ patientId, matchedOn }) => ({ patientId, matchedOn }))
      .sort((a, b) => a.patientId.localeCompare(b.patientId, "en")),
    matchedOn: chosen.matchedOn,
  };
}

/**
 * Orders a pair of ids so the same two patients always produce the same row,
 * satisfying the `patient_id_a < patient_id_b` constraint on
 * `duplicate_candidate`.
 */
export function orderPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

/** The `match_reason` value for a duplicate candidate. */
export function matchReason(
  matchedOn: readonly MatchKey[],
): "phone" | "email" | "phone_and_email" {
  if (matchedOn.length === 2) return "phone_and_email";
  return matchedOn[0];
}
