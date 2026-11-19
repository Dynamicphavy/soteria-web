/**
 * Recording public form submissions.
 *
 * This is the write path for the whole staff portal: everything staff later
 * search through arrives here, from the booking form or the contact form on
 * the public site.
 *
 * Each call runs in one transaction, so a submission is either fully recorded
 * — patient identity, submission, follow-up row, duplicate flags, audit — or
 * not recorded at all. The public form must never be able to leave a
 * half-written record behind.
 */

import { getDb, type Database, type Queryable } from "./client";
import { recordAudit } from "./audit";
import {
  decideMatch,
  matchReason,
  normalizeEmail,
  normalizeName,
  normalizePhone,
  orderPair,
  type MatchKey,
  type PatientCandidate,
} from "./identity";

export type SubmittedIdentity = {
  name: string;
  phone?: string;
  email?: string;
};

export type AppointmentSubmissionInput = SubmittedIdentity & {
  serviceSlug: string;
  referringDoctor?: string;
  /** ISO `yyyy-mm-dd`, as the date input gives it. */
  preferredDate?: string;
  preferredTime?: string;
  notes?: string;
  consentGiven: boolean;
};

export type ContactSubmissionInput = SubmittedIdentity & {
  subject?: string;
  message: string;
};

export type RecordedSubmission = {
  submissionId: string;
  patientId: string;
  /** True if this submission created a new patient identity. */
  patientCreated: boolean;
  /** How many duplicate candidates this submission raised for staff review. */
  duplicatesRaised: number;
};

/* ------------------------------------------------------------------ */
/* Identity resolution against the database                            */
/* ------------------------------------------------------------------ */

async function resolvePatient(
  tx: Queryable,
  identity: SubmittedIdentity,
): Promise<{ patientId: string; created: boolean; duplicatesRaised: number }> {
  const displayName = normalizeName(identity.name);
  const phone = normalizePhone(identity.phone);
  const email = normalizeEmail(identity.email);

  // `FOR UPDATE` so two submissions arriving at once cannot both decide to
  // create a patient for the same phone number.
  //
  // `COALESCE(merged_into_id, id)` is why a merge does not cost us a future
  // match. A record that has been absorbed still holds the phone number and
  // email address it was created with, and somebody who booked under the old
  // number will use it again — but the submission has to land on the record
  // staff can actually find. So the row keeps matching and reports the
  // survivor's id.
  const { rows } = await tx.query<{
    id: string;
    phone_normalized: string | null;
    email_normalized: string | null;
  }>(
    `SELECT COALESCE(p.merged_into_id, p.id) AS id,
            p.phone_normalized,
            p.email_normalized
       FROM patient p
      WHERE ($1::text IS NOT NULL AND p.phone_normalized = $1)
         OR ($2::text IS NOT NULL AND p.email_normalized = $2)
      ORDER BY p.id
        FOR UPDATE`,
    [phone, email],
  );

  const candidates: PatientCandidate[] = rows.map((r) => ({
    id: r.id,
    phoneNormalized: r.phone_normalized,
    emailNormalized: r.email_normalized,
  }));

  const decision = decideMatch(
    { phoneNormalized: phone, emailNormalized: email },
    candidates,
  );

  /** Flags look-alike records for a human, in both the create and link paths. */
  const raiseDuplicates = async (
    patientId: string,
    flags: readonly { patientId: string; matchedOn: readonly MatchKey[] }[],
  ) => {
    let raised = 0;

    for (const other of flags) {
      const [a, b] = orderPair(patientId, other.patientId);
      const { rows } = await tx.query<{ id: string }>(
        `INSERT INTO duplicate_candidate (patient_id_a, patient_id_b, match_reason)
         VALUES ($1, $2, $3)
         ON CONFLICT (patient_id_a, patient_id_b) DO NOTHING
         RETURNING id`,
        [a, b, matchReason(other.matchedOn)],
      );

      if (rows.length > 0) {
        raised += 1;
        await recordAudit(tx, {
          action: "duplicate.raised",
          entityType: "duplicate_candidate",
          entityId: rows[0].id,
          detail: {
            patientIdA: a,
            patientIdB: b,
            reason: matchReason(other.matchedOn),
          },
        });
      }
    }

    return raised;
  };

  if (decision.kind === "create") {
    const { rows: created } = await tx.query<{ id: string }>(
      `INSERT INTO patient (display_name, phone_normalized, email_normalized)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [displayName, phone, email],
    );
    const patientId = created[0].id;

    await tx.query(
      `INSERT INTO patient_follow_up (patient_id) VALUES ($1)
       ON CONFLICT (patient_id) DO NOTHING`,
      [patientId],
    );
    await recordAudit(tx, {
      action: "patient.created",
      entityType: "patient",
      entityId: patientId,
      detail: { hasPhone: phone !== null, hasEmail: email !== null },
    });

    const duplicatesRaised = await raiseDuplicates(
      patientId,
      decision.duplicatesOf,
    );

    return { patientId, created: true, duplicatesRaised };
  }

  const { patientId } = decision;

  // Refresh the derived identity row. `COALESCE` only fills gaps: if we know
  // a phone number already we keep it, because the patient row is a lookup
  // aid and the submissions remain the record of what was actually sent. A
  // second, different email is still findable — the staff search covers
  // submitted addresses as well as the patient's primary one.
  await tx.query(
    `UPDATE patient
        SET display_name       = COALESCE(NULLIF($2, ''), display_name),
            phone_normalized   = COALESCE(phone_normalized, $3),
            email_normalized   = COALESCE(email_normalized, $4),
            last_submission_at = now(),
            updated_at         = now()
      WHERE id = $1`,
    [patientId, displayName, phone, email],
  );

  await recordAudit(tx, {
    action: "patient.linked",
    entityType: "patient",
    entityId: patientId,
    detail: { matchedOn: decision.matchedOn },
  });

  const duplicatesRaised = await raiseDuplicates(
    patientId,
    decision.duplicatesOf,
  );

  return { patientId, created: false, duplicatesRaised };
}

/* ------------------------------------------------------------------ */
/* Insert helpers                                                      */
/* ------------------------------------------------------------------ */

/** Empty strings become NULL — an unfilled optional field is absent, not blank. */
function orNull(value: string | undefined | null): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed === "" ? null : trimmed;
}

async function insertSubmission(
  tx: Queryable,
  patientId: string,
  source: "appointment" | "contact",
  identity: SubmittedIdentity,
): Promise<string> {
  const { rows } = await tx.query<{ id: string }>(
    `INSERT INTO submission
       (patient_id, source, submitted_name, submitted_phone, submitted_email)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [
      patientId,
      source,
      normalizeName(identity.name),
      orNull(identity.phone),
      orNull(identity.email),
    ],
  );
  return rows[0].id;
}

/* ------------------------------------------------------------------ */
/* Public API                                                         */
/* ------------------------------------------------------------------ */

export async function recordAppointmentSubmission(
  input: AppointmentSubmissionInput,
  db?: Database,
): Promise<RecordedSubmission> {
  const database = db ?? (await getDb());

  return database.transaction(async (tx) => {
    const { patientId, created, duplicatesRaised } = await resolvePatient(
      tx,
      input,
    );
    const submissionId = await insertSubmission(
      tx,
      patientId,
      "appointment",
      input,
    );

    await tx.query(
      `INSERT INTO appointment_submission
         (submission_id, service_slug, referring_doctor,
          preferred_date, preferred_time, notes, consent_given)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        submissionId,
        input.serviceSlug,
        orNull(input.referringDoctor),
        orNull(input.preferredDate),
        orNull(input.preferredTime),
        orNull(input.notes),
        input.consentGiven,
      ],
    );

    await recordAudit(tx, {
      action: "submission.received",
      entityType: "submission",
      entityId: submissionId,
      detail: {
        source: "appointment",
        patientId,
        serviceSlug: input.serviceSlug,
      },
    });

    return {
      submissionId,
      patientId,
      patientCreated: created,
      duplicatesRaised,
    };
  });
}

export async function recordContactSubmission(
  input: ContactSubmissionInput,
  db?: Database,
): Promise<RecordedSubmission> {
  const database = db ?? (await getDb());

  return database.transaction(async (tx) => {
    const { patientId, created, duplicatesRaised } = await resolvePatient(
      tx,
      input,
    );
    const submissionId = await insertSubmission(tx, patientId, "contact", input);

    await tx.query(
      `INSERT INTO contact_submission (submission_id, subject, message)
       VALUES ($1, $2, $3)`,
      [submissionId, orNull(input.subject), input.message.trim()],
    );

    await recordAudit(tx, {
      action: "submission.received",
      entityType: "submission",
      entityId: submissionId,
      detail: { source: "contact", patientId },
    });

    return {
      submissionId,
      patientId,
      patientCreated: created,
      duplicatesRaised,
    };
  });
}
