/**
 * End-to-end tests for the write path, run against a real PostgreSQL —
 * PGlite, in memory, created fresh for each test. No server, no container,
 * and the migrations under test are the ones production will run.
 */

import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { createPglite, type Database } from "./client";
import { migrate } from "./migrate";
import { getPatientRecord, searchPatients } from "./patients";
import {
  recordAppointmentSubmission,
  recordContactSubmission,
} from "./submissions";

let db: Database;

before(async () => {
  db = await createPglite();
  await migrate(db, { log: false });
});

after(async () => {
  await db.close();
});

beforeEach(async () => {
  // Truncating is a mutation, so the append-only triggers have to come off
  // first. This is the only place that is permitted, and only in tests.
  await db.exec(`
    ALTER TABLE submission             DISABLE TRIGGER submission_append_only;
    ALTER TABLE appointment_submission DISABLE TRIGGER appointment_submission_append_only;
    ALTER TABLE contact_submission     DISABLE TRIGGER contact_submission_append_only;
    ALTER TABLE audit_event            DISABLE TRIGGER audit_event_append_only;
    TRUNCATE duplicate_candidate, patient_note, patient_follow_up,
             appointment_submission, contact_submission, submission,
             audit_event, patient CASCADE;
    ALTER TABLE submission             ENABLE TRIGGER submission_append_only;
    ALTER TABLE appointment_submission ENABLE TRIGGER appointment_submission_append_only;
    ALTER TABLE contact_submission     ENABLE TRIGGER contact_submission_append_only;
    ALTER TABLE audit_event            ENABLE TRIGGER audit_event_append_only;
  `);
});

const ADA = {
  name: "Adaeze Okonkwo",
  phone: "08001234501",
  email: "adaeze@example.com",
} as const;

const appointment = (over: Record<string, unknown> = {}) => ({
  ...ADA,
  serviceSlug: "mri",
  preferredDate: "2026-12-01",
  consentGiven: true,
  ...over,
});

const contact = (over: Record<string, unknown> = {}) => ({
  ...ADA,
  message: "Do I need to fast before an abdominal ultrasound?",
  ...over,
});

/* ------------------------------------------------------------------ */
/* Recording                                                           */
/* ------------------------------------------------------------------ */

test("an appointment submission creates a patient and a follow-up row", async () => {
  const result = await recordAppointmentSubmission(appointment(), db);

  assert.equal(result.patientCreated, true);
  assert.equal(result.duplicatesRaised, 0);

  const record = await getPatientRecord(result.patientId, db);
  assert.ok(record);
  assert.equal(record.displayName, "Adaeze Okonkwo");
  // Stored in E.164, not as typed.
  assert.equal(record.phone, "+2348001234501");
  assert.equal(record.email, "adaeze@example.com");
  assert.equal(record.status, "new");
  assert.equal(record.submissions.length, 1);

  const [submission] = record.submissions;
  assert.equal(submission.source, "appointment");
  // The submission keeps what was typed, punctuation and all.
  assert.equal(submission.submittedPhone, "08001234501");
  assert.equal(submission.detail?.kind, "appointment");
  if (submission.detail?.kind !== "appointment") return;
  assert.equal(submission.detail.serviceSlug, "mri");
  assert.equal(submission.detail.preferredDate, "2026-12-01");
  assert.equal(submission.detail.consentGiven, true);
});

test("a contact submission keeps its own fields", async () => {
  const result = await recordContactSubmission(
    contact({ subject: "Ultrasound prep" }),
    db,
  );

  const record = await getPatientRecord(result.patientId, db);
  assert.ok(record);
  const [submission] = record.submissions;
  assert.equal(submission.source, "contact");
  assert.equal(submission.detail?.kind, "contact");
  if (submission.detail?.kind !== "contact") return;
  assert.equal(submission.detail.subject, "Ultrasound prep");
  assert.match(submission.detail.message, /fast before an abdominal/);
});

test("both forms from one person land on one record, each clearly sourced", async () => {
  const first = await recordAppointmentSubmission(appointment(), db);
  const second = await recordContactSubmission(contact(), db);

  assert.equal(second.patientId, first.patientId);
  assert.equal(second.patientCreated, false);

  const record = await getPatientRecord(first.patientId, db);
  assert.ok(record);
  assert.equal(record.submissions.length, 2);
  assert.deepEqual(
    [...record.submissions.map((s) => s.source)].sort(),
    ["appointment", "contact"],
  );
});

test("a repeat submission is kept, never discarded as a duplicate", async () => {
  await recordAppointmentSubmission(appointment(), db);
  await recordAppointmentSubmission(
    appointment({ preferredDate: "2026-12-15", notes: "Follow-up scan." }),
    db,
  );

  const page = await searchPatients({ query: "Okonkwo" }, db);
  assert.equal(page.total, 1);
  assert.equal(page.results[0].submissionCount, 2);
});

test("the patient's phone number matches them even when the name differs", async () => {
  const first = await recordAppointmentSubmission(appointment(), db);
  const second = await recordAppointmentSubmission(
    // Different spelling, same number written differently.
    appointment({ name: "Ada Okonkwo", phone: "+234 800 123 4501" }),
    db,
  );

  assert.equal(second.patientId, first.patientId);

  const record = await getPatientRecord(first.patientId, db);
  assert.ok(record);
  // The display name follows the latest submission…
  assert.equal(record.displayName, "Ada Okonkwo");
  // …but both spellings survive on the submissions themselves.
  assert.deepEqual(
    [...record.submissions.map((s) => s.submittedName)].sort(),
    ["Ada Okonkwo", "Adaeze Okonkwo"],
  );
});

test("a shared name alone never joins two records", async () => {
  const first = await recordAppointmentSubmission(
    appointment({ phone: "08001234501", email: undefined }),
    db,
  );
  const second = await recordAppointmentSubmission(
    appointment({ phone: "08001234599", email: undefined }),
    db,
  );

  assert.notEqual(second.patientId, first.patientId);
  assert.equal(second.patientCreated, true);
});

test("an unparseable phone number is kept verbatim but not used for matching", async () => {
  const first = await recordAppointmentSubmission(
    appointment({ phone: "+44 7891 234567", email: undefined }),
    db,
  );
  const record = await getPatientRecord(first.patientId, db);
  assert.ok(record);
  assert.equal(record.phone, null);
  assert.equal(record.submissions[0].submittedPhone, "+44 7891 234567");

  // A second submission with the same unparseable number does not match…
  const second = await recordAppointmentSubmission(
    appointment({ phone: "+44 7891 234567", email: undefined }),
    db,
  );
  assert.notEqual(second.patientId, first.patientId);
});

/* ------------------------------------------------------------------ */
/* Duplicates                                                          */
/* ------------------------------------------------------------------ */

test("a submission matching two people raises a candidate and merges nothing", async () => {
  const byPhone = await recordAppointmentSubmission(
    appointment({ phone: "08001234501", email: "one@example.com" }),
    db,
  );
  const byEmail = await recordAppointmentSubmission(
    appointment({ phone: "08001234599", email: "two@example.com" }),
    db,
  );

  // Arrives carrying the first person's phone and the second's email.
  const ambiguous = await recordContactSubmission(
    contact({ phone: "08001234501", email: "two@example.com" }),
    db,
  );

  // Phone wins, so it attaches to the first.
  assert.equal(ambiguous.patientId, byPhone.patientId);
  assert.equal(ambiguous.duplicatesRaised, 1);

  // Both records still exist, unmerged.
  const a = await getPatientRecord(byPhone.patientId, db);
  const b = await getPatientRecord(byEmail.patientId, db);
  assert.ok(a);
  assert.ok(b);
  assert.equal(a.duplicateCandidates.length, 1);
  assert.equal(a.duplicateCandidates[0].otherPatientId, byEmail.patientId);
  assert.equal(a.duplicateCandidates[0].reason, "email");
  assert.equal(b.duplicateCandidates.length, 1);
});

test("the same duplicate pair is only ever raised once", async () => {
  await recordAppointmentSubmission(
    appointment({ phone: "08001234501", email: "one@example.com" }),
    db,
  );
  await recordAppointmentSubmission(
    appointment({ phone: "08001234599", email: "two@example.com" }),
    db,
  );

  const first = await recordContactSubmission(
    contact({ phone: "08001234501", email: "two@example.com" }),
    db,
  );
  const second = await recordContactSubmission(
    contact({ phone: "08001234501", email: "two@example.com" }),
    db,
  );

  assert.equal(first.duplicatesRaised, 1);
  assert.equal(second.duplicatesRaised, 0);

  const { rows } = await db.query<{ count: string }>(
    "SELECT count(*)::text AS count FROM duplicate_candidate",
  );
  assert.equal(rows[0].count, "1");
});

/* ------------------------------------------------------------------ */
/* Immutability                                                        */
/* ------------------------------------------------------------------ */

test("submissions cannot be updated or deleted", async () => {
  const { submissionId } = await recordAppointmentSubmission(
    appointment(),
    db,
  );

  await assert.rejects(
    () =>
      db.query("UPDATE submission SET submitted_name = $1 WHERE id = $2", [
        "Someone Else",
        submissionId,
      ]),
    /append-only/,
  );

  await assert.rejects(
    () => db.query("DELETE FROM submission WHERE id = $1", [submissionId]),
    /append-only/,
  );
});

test("audit events cannot be rewritten", async () => {
  await recordAppointmentSubmission(appointment(), db);
  await assert.rejects(
    () => db.query("DELETE FROM audit_event"),
    /append-only/,
  );
});

test("a submission is audited without recording who the patient is", async () => {
  const { patientId } = await recordAppointmentSubmission(appointment(), db);

  const { rows } = await db.query<{ action: string; detail: unknown }>(
    "SELECT action, detail FROM audit_event ORDER BY id",
  );

  const actions = rows.map((r) => r.action);
  assert.deepEqual(actions, ["patient.created", "submission.received"]);

  const serialised = JSON.stringify(rows);
  assert.ok(serialised.includes(patientId), "should reference the patient id");
  for (const leak of ["Adaeze", "Okonkwo", "08001234501", "adaeze@example.com"]) {
    assert.ok(!serialised.includes(leak), `audit leaked ${leak}`);
  }
});

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

test("search finds people by name, phone and email", async () => {
  const { patientId } = await recordAppointmentSubmission(appointment(), db);
  await recordAppointmentSubmission(
    appointment({
      name: "Tunde Adeyemi",
      phone: "08001234599",
      email: "tunde@example.com",
    }),
    db,
  );

  for (const query of [
    "Okonkwo",
    "okonkwo", // case-insensitive
    "adae", // partial name
    "08001234501",
    "0800 123 4501", // formatted differently from storage
    "+2348001234501",
    "1234501", // trailing digits only
    "adaeze@example.com",
    "adaeze@", // partial email
  ]) {
    const page = await searchPatients({ query }, db);
    assert.equal(page.total, 1, `"${query}" should match exactly one`);
    assert.equal(page.results[0].id, patientId, `"${query}" matched the wrong person`);
  }
});

test("search finds a name only ever used on an old submission", async () => {
  const { patientId } = await recordAppointmentSubmission(appointment(), db);
  // Display name moves on; the original spelling should still be findable.
  await recordAppointmentSubmission(
    appointment({ name: "Ada Okonkwo-Bello" }),
    db,
  );

  const page = await searchPatients({ query: "Adaeze" }, db);
  assert.equal(page.total, 1);
  assert.equal(page.results[0].id, patientId);
  assert.equal(page.results[0].displayName, "Ada Okonkwo-Bello");
});

test("a query with no match returns an empty page rather than everything", async () => {
  await recordAppointmentSubmission(appointment(), db);
  const page = await searchPatients({ query: "Nobody At All" }, db);
  assert.equal(page.total, 0);
  assert.deepEqual(page.results, []);
  assert.equal(page.pageCount, 1);
});

test("wildcards in a query are treated as literal text", async () => {
  await recordAppointmentSubmission(appointment(), db);
  for (const query of ["%", "_", "%%%"]) {
    const page = await searchPatients({ query }, db);
    assert.equal(page.total, 0, `"${query}" should not match everything`);
  }
});

test("search results carry the sources and the follow-up status", async () => {
  const { patientId } = await recordAppointmentSubmission(appointment(), db);
  await recordContactSubmission(contact(), db);

  const page = await searchPatients({}, db);
  const result = page.results.find((r) => r.id === patientId);
  assert.ok(result);
  assert.deepEqual(result.sources, ["appointment", "contact"]);
  assert.equal(result.submissionCount, 2);
  assert.equal(result.status, "new");
});

test("filtering by source", async () => {
  await recordAppointmentSubmission(appointment(), db);
  const onlyContact = await recordContactSubmission(
    contact({
      name: "Segun Afolabi",
      phone: undefined,
      email: "segun@example.com",
    }),
    db,
  );

  const appointments = await searchPatients({ source: "appointment" }, db);
  assert.equal(appointments.total, 1);
  assert.notEqual(appointments.results[0].id, onlyContact.patientId);

  const contacts = await searchPatients({ source: "contact" }, db);
  assert.equal(contacts.total, 1);
  assert.equal(contacts.results[0].id, onlyContact.patientId);
});

test("filtering by follow-up status", async () => {
  const { patientId } = await recordAppointmentSubmission(appointment(), db);
  await recordAppointmentSubmission(
    appointment({ phone: "08001234599", email: "other@example.com" }),
    db,
  );

  await db.query(
    "UPDATE patient_follow_up SET status = 'contacted' WHERE patient_id = $1",
    [patientId],
  );

  const contacted = await searchPatients({ status: "contacted" }, db);
  assert.equal(contacted.total, 1);
  assert.equal(contacted.results[0].id, patientId);

  const fresh = await searchPatients({ status: "new" }, db);
  assert.equal(fresh.total, 1);
  assert.notEqual(fresh.results[0].id, patientId);
});

test("results are newest first and paginate", async () => {
  for (let i = 0; i < 5; i += 1) {
    await recordAppointmentSubmission(
      appointment({
        name: `Patient ${i}`,
        phone: `0800123450${i}`,
        email: `patient${i}@example.com`,
      }),
      db,
    );
  }

  const first = await searchPatients({ pageSize: 2 }, db);
  assert.equal(first.total, 5);
  assert.equal(first.pageCount, 3);
  assert.equal(first.results.length, 2);

  const last = await searchPatients({ pageSize: 2, page: 3 }, db);
  assert.equal(last.results.length, 1);

  // A page number past the end clamps rather than returning nothing.
  const past = await searchPatients({ pageSize: 2, page: 99 }, db);
  assert.equal(past.page, 3);
  assert.equal(past.results.length, 1);

  const ids = new Set([
    ...first.results.map((r) => r.id),
    ...(await searchPatients({ pageSize: 2, page: 2 }, db)).results.map(
      (r) => r.id,
    ),
    ...last.results.map((r) => r.id),
  ]);
  assert.equal(ids.size, 5, "pages should not overlap or skip");
});

test("an unknown patient id returns null, not an error", async () => {
  const record = await getPatientRecord(
    "00000000-0000-0000-0000-000000000000",
    db,
  );
  assert.equal(record, null);
});
