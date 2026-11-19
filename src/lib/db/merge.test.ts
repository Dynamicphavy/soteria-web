/**
 * Duplicate review and merging, against a real PostgreSQL (PGlite, in
 * memory).
 *
 * The questions these answer are the ones that would be expensive to get
 * wrong in a clinic: does a merge lose anything, does the absorbed record
 * stay findable, and can it be undone.
 */

import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { createPglite, type Database } from "./client";
import { migrate } from "./migrate";
import { getPatientRecord, searchPatients } from "./patients";
import { getPatientHistory, addNote } from "./record";
import {
  recordAppointmentSubmission,
  recordContactSubmission,
} from "./submissions";
import { createStaffUser } from "../auth/store";
import {
  countOpenCandidates,
  dismissCandidate,
  getDuplicateCandidate,
  listDuplicateCandidates,
  mergeGroup,
  mergePatients,
  reopenCandidate,
  unmergePatient,
} from "./merge";

let db: Database;
let admin: string;

before(async () => {
  db = await createPglite();
  await migrate(db, { log: false });
});

after(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.exec(`
    ALTER TABLE submission                 DISABLE TRIGGER submission_append_only;
    ALTER TABLE appointment_submission     DISABLE TRIGGER appointment_submission_append_only;
    ALTER TABLE contact_submission         DISABLE TRIGGER contact_submission_append_only;
    ALTER TABLE audit_event                DISABLE TRIGGER audit_event_append_only;
    ALTER TABLE patient_note_revision      DISABLE TRIGGER patient_note_revision_append_only;
    TRUNCATE patient_note_revision, patient_note, duplicate_candidate,
             patient_follow_up, appointment_submission, contact_submission,
             submission, audit_event, staff_session, staff_sign_in_attempt,
             staff_user, patient CASCADE;
    ALTER TABLE submission                 ENABLE TRIGGER submission_append_only;
    ALTER TABLE appointment_submission     ENABLE TRIGGER appointment_submission_append_only;
    ALTER TABLE contact_submission         ENABLE TRIGGER contact_submission_append_only;
    ALTER TABLE audit_event                ENABLE TRIGGER audit_event_append_only;
    ALTER TABLE patient_note_revision      ENABLE TRIGGER patient_note_revision_append_only;
  `);

  admin = (
    await createStaffUser(
      {
        email: "tunde@theplacesoteria.org",
        name: "Tunde Manager",
        role: "administrator",
        password: "a scratch passphrase one",
      },
      db,
    )
  ).id;
});

/**
 * Two records for the same person: a booking under one spelling and a
 * message under another, sharing an email address but with different phone
 * numbers — which is exactly what the identity rules refuse to merge on
 * their own, so a candidate is raised.
 */
async function twoLookalikes() {
  const first = await recordAppointmentSubmission(
    {
      name: "Chidinma Eze",
      phone: "08001234501",
      email: "shared@example.com",
      serviceSlug: "mri",
      consentGiven: true,
    },
    db,
  );

  const second = await recordContactSubmission(
    {
      name: "Chidi Eze",
      phone: "08001234599",
      email: "shared@example.com",
      subject: "Scan results",
      message: "Please call me about my results.",
    },
    db,
  );

  assert.notEqual(first.patientId, second.patientId);
  assert.equal(second.duplicatesRaised, 1);

  const { candidates } = await listDuplicateCandidates({}, db);
  assert.equal(candidates.length, 1);

  return { first: first.patientId, second: second.patientId, candidate: candidates[0] };
}

/* ------------------------------------------------------------------ */
/* Reading the queue                                                   */
/* ------------------------------------------------------------------ */

test("the queue shows both records side by side", async () => {
  const { candidate } = await twoLookalikes();

  assert.equal(candidate.status, "open");
  assert.equal(candidate.reason, "email");
  const names = [candidate.a.displayName, candidate.b.displayName].sort();
  assert.deepEqual(names, ["Chidi Eze", "Chidinma Eze"]);

  for (const side of [candidate.a, candidate.b]) {
    assert.equal(side.submissionCount, 1);
    assert.equal(side.email, "shared@example.com");
    assert.equal(side.mergedIntoId, null);
    assert.equal(side.status, "new");
  }

  assert.equal(await countOpenCandidates(db), 1);
});

/* ------------------------------------------------------------------ */
/* Dismissing                                                          */
/* ------------------------------------------------------------------ */

test("dismissing records who decided, and leaves both records alone", async () => {
  const { first, second, candidate } = await twoLookalikes();

  const outcome = await dismissCandidate(candidate.id, admin, db);
  assert.equal(outcome.ok, true);
  assert.equal(outcome.ok && outcome.candidate.status, "dismissed");
  assert.equal(outcome.ok && outcome.candidate.reviewedByName, "Tunde Manager");

  assert.equal(await countOpenCandidates(db), 0);

  // Neither record moved.
  for (const id of [first, second]) {
    const record = await getPatientRecord(id, db);
    assert.equal(record?.mergedIntoId, null);
    assert.equal(record?.submissions.length, 1);
  }

  // And it shows in both records' histories.
  for (const id of [first, second]) {
    const history = await getPatientHistory(id, db);
    assert.ok(history.some((entry) => entry.action === "duplicate.dismissed"));
  }
});

test("a dismissed pair can be put back on the list", async () => {
  // It has to be reversible: raiseDuplicates inserts ON CONFLICT DO NOTHING,
  // so a pair dismissed by mistake would otherwise never be raised again.
  const { candidate } = await twoLookalikes();

  await dismissCandidate(candidate.id, admin, db);
  const outcome = await reopenCandidate(candidate.id, admin, db);

  assert.equal(outcome.ok, true);
  assert.equal(outcome.ok && outcome.candidate.status, "open");
  assert.equal(await countOpenCandidates(db), 1);
});

test("the second person to review a pair is told, not ignored", async () => {
  const { candidate } = await twoLookalikes();

  assert.equal((await dismissCandidate(candidate.id, admin, db)).ok, true);

  const again = await dismissCandidate(candidate.id, admin, db);
  assert.equal(again.ok, false);
  assert.equal(again.ok === false && again.reason, "wrong_state");

  const missing = await dismissCandidate(
    "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
    admin,
    db,
  );
  assert.equal(missing.ok === false && missing.reason, "unknown");
});

/* ------------------------------------------------------------------ */
/* Merging                                                             */
/* ------------------------------------------------------------------ */

test("a merge keeps every submission and shows them on one record", async () => {
  const { first, second, candidate } = await twoLookalikes();

  const outcome = await mergePatients(first, second, admin, db);
  assert.equal(outcome.ok, true);
  assert.equal(outcome.ok && outcome.submissionsAbsorbed, 1);

  const survivor = await getPatientRecord(first, db);
  assert.equal(survivor?.submissions.length, 2);
  // Both spellings survive, on the submissions they arrived with.
  const names = survivor!.submissions.map((s) => s.submittedName).sort();
  assert.deepEqual(names, ["Chidi Eze", "Chidinma Eze"]);
  assert.deepEqual(
    survivor!.mergedFrom.map((m) => m.displayName),
    ["Chidi Eze"],
  );
  assert.equal(survivor!.mergedFrom[0].mergedByName, "Tunde Manager");

  // The absorbed record still exists and says where it went.
  const absorbed = await getPatientRecord(second, db);
  assert.equal(absorbed?.mergedIntoId, first);

  // And the pair is closed.
  assert.equal((await getDuplicateCandidate(candidate.id, db))?.status, "merged");
  assert.equal(await countOpenCandidates(db), 0);
});

test("nothing is deleted — the submission rows are untouched", async () => {
  const { first, second } = await twoLookalikes();
  const { rows: before } = await db.query<{ count: string }>(
    "SELECT count(*)::text AS count FROM submission",
  );

  await mergePatients(first, second, admin, db);

  const { rows: after } = await db.query<{ count: string; patients: string }>(
    `SELECT count(*)::text AS count,
            count(DISTINCT patient_id)::text AS patients FROM submission`,
  );
  assert.equal(after[0].count, before[0].count);
  // Still attached to the patient row each arrived under.
  assert.equal(after[0].patients, "2");
});

test("the absorbed record leaves the lookup but stays findable", async () => {
  const { first, second } = await twoLookalikes();
  await mergePatients(first, second, admin, db);

  const all = await searchPatients({}, db);
  assert.equal(all.total, 1);
  assert.equal(all.results[0].id, first);
  // Both submissions count towards the surviving record.
  assert.equal(all.results[0].submissionCount, 2);
  assert.deepEqual(all.results[0].sources.sort(), ["appointment", "contact"]);

  // Searching for the absorbed record's own details finds the survivor —
  // that is the whole point of a merge, and of keeping the submissions.
  for (const query of ["Chidi Eze", "08001234599"]) {
    const found = await searchPatients({ query }, db);
    assert.equal(found.total, 1, `searching ${query}`);
    assert.equal(found.results[0].id, first, `searching ${query}`);
  }
});

test("the survivor fills empty fields and overwrites nothing", async () => {
  // A contact-only enquiry with no phone number, then a booking with one.
  const bare = await recordContactSubmission(
    { name: "Ngozi Bello", email: "ngozi@example.com", message: "Opening hours?" },
    db,
  );
  const full = await recordAppointmentSubmission(
    {
      name: "Ngozi B",
      phone: "08001234577",
      email: "other@example.com",
      serviceSlug: "ct",
      consentGiven: true,
    },
    db,
  );

  const outcome = await mergePatients(bare.patientId, full.patientId, admin, db);
  assert.equal(outcome.ok, true);
  assert.deepEqual(outcome.ok && outcome.filled, ["phone"]);

  const survivor = await getPatientRecord(bare.patientId, db);
  assert.equal(survivor?.phone, "+2348001234577");
  // The email it already had is kept, not replaced.
  assert.equal(survivor?.email, "ngozi@example.com");
});

test("notes and history from both records end up on the survivor", async () => {
  const { first, second } = await twoLookalikes();
  await addNote(second, "Rang her, no answer.", admin, db);

  await mergePatients(first, second, admin, db);

  const survivor = await getPatientRecord(first, db);
  assert.equal(survivor?.notes.length, 1);
  assert.equal(survivor?.notes[0].body, "Rang her, no answer.");

  const history = await getPatientHistory(survivor!.groupIds, db);
  // Both records' creation, both submissions, the flag, the note, the merge.
  assert.ok(history.some((e) => e.action === "duplicate.merged"));
  assert.equal(history.filter((e) => e.action === "patient.created").length, 2);
  assert.equal(history.filter((e) => e.action === "note.added").length, 1);
});

test("a later submission attaches to the survivor, not the absorbed record", async () => {
  const { first, second } = await twoLookalikes();
  await mergePatients(first, second, admin, db);

  // Same phone number as the record that was absorbed.
  const again = await recordContactSubmission(
    {
      name: "Chidi Eze",
      phone: "08001234599",
      email: "shared@example.com",
      message: "Any update?",
    },
    db,
  );

  assert.equal(again.patientCreated, false);
  assert.equal(again.patientId, first);
});

test("merging a record that has already absorbed others keeps the group flat", async () => {
  const { first, second } = await twoLookalikes();
  const third = await recordAppointmentSubmission(
    {
      name: "Chidinma E",
      phone: "08001234512",
      email: "shared@example.com",
      serviceSlug: "ultrasound",
      consentGiven: true,
    },
    db,
  );

  // second absorbs third, then first absorbs second.
  await mergePatients(second, third.patientId, admin, db);
  await mergePatients(first, second, admin, db);

  // Everything points at the one surviving record — no chains to follow.
  assert.deepEqual(
    (await mergeGroup(first, db)).sort(),
    [first, second, third.patientId].sort(),
  );
  const survivor = await getPatientRecord(first, db);
  assert.equal(survivor?.submissions.length, 3);
  assert.equal(survivor?.mergedFrom.length, 2);
  assert.equal((await searchPatients({}, db)).total, 1);
});

test("merging the same pair twice is refused", async () => {
  const { first, second } = await twoLookalikes();
  await mergePatients(first, second, admin, db);

  const again = await mergePatients(first, second, admin, db);
  assert.equal(again.ok, false);
  assert.equal(again.ok === false && again.reason, "already_merged");

  const itself = await mergePatients(first, first, admin, db);
  assert.equal(itself.ok === false && itself.reason, "same_record");
});

test("another record's open pair is carried forward, not lost", async () => {
  // A and C are flagged; then C is merged into B. Nobody has decided whether
  // A and C are the same person, so the question has to follow C.
  const a = await recordContactSubmission(
    { name: "Bisi One", phone: "08001234521", email: "bisi@example.com", message: "Hello" },
    db,
  );
  const c = await recordAppointmentSubmission(
    {
      name: "Bisi Two",
      phone: "08001234522",
      email: "bisi@example.com",
      serviceSlug: "xray",
      consentGiven: true,
    },
    db,
  );
  const b = await recordContactSubmission(
    { name: "Bisi Three", phone: "08001234522", message: "Hello again" },
    db,
  );
  // b matched c on phone, so it linked rather than creating a record.
  assert.equal(b.patientId, c.patientId);

  // Give B a record of its own to merge C into.
  const standalone = await recordContactSubmission(
    { name: "Bisi Four", phone: "08001234523", message: "Third enquiry" },
    db,
  );

  const before = await listDuplicateCandidates({ status: "open" }, db);
  assert.equal(before.total, 1);

  await mergePatients(standalone.patientId, c.patientId, admin, db);

  const open = await listDuplicateCandidates({ status: "open" }, db);
  assert.equal(open.total, 1);
  const ids = [open.candidates[0].a.id, open.candidates[0].b.id].sort();
  assert.deepEqual(ids, [a.patientId, standalone.patientId].sort());

  const superseded = await listDuplicateCandidates({ status: "superseded" }, db);
  assert.equal(superseded.total, 1);
});

/**
 * Three records sharing an email with different phone numbers, so the
 * identity rules flag rather than link, plus a fourth record to merge one of
 * them into. Returns the pair between `one` and `two`.
 */
async function pairAndSomewhereToMerge() {
  const one = await recordContactSubmission(
    { name: "Dapo One", phone: "08001234531", email: "dapo@example.com", message: "Hello" },
    db,
  );
  const two = await recordAppointmentSubmission(
    {
      name: "Dapo Two",
      phone: "08001234532",
      email: "dapo@example.com",
      serviceSlug: "xray",
      consentGiven: true,
    },
    db,
  );
  const survivor = await recordContactSubmission(
    { name: "Dapo Three", phone: "08001234533", message: "Third enquiry" },
    db,
  );

  const open = await listDuplicateCandidates({ status: "open" }, db);
  assert.equal(open.total, 1);

  return {
    one: one.patientId,
    two: two.patientId,
    survivor: survivor.patientId,
    candidate: open.candidates[0],
  };
}

test("a dismissed pair is closed by a merge, not left on the list", async () => {
  // Staff decide one and two are different people. Two is later merged into
  // a third record. The dismissed pair now names a record that no longer
  // exists on its own, so it has to stop being something anybody can act on.
  const { one, two, survivor, candidate } = await pairAndSomewhereToMerge();
  assert.equal((await dismissCandidate(candidate.id, admin, db)).ok, true);

  assert.equal((await mergePatients(survivor, two, admin, db)).ok, true);

  assert.equal((await getDuplicateCandidate(candidate.id, db))?.status, "superseded");
  assert.equal((await listDuplicateCandidates({ status: "dismissed" }, db)).total, 0);

  // And nothing is raised against the survivor. Somebody decided these were
  // two different people; if two and the survivor are the same person, that
  // decision covers the survivor as well. Re-raising it would put a question
  // staff have already answered back in front of them.
  const openNow = await listDuplicateCandidates({ status: "open" }, db);
  assert.equal(openNow.total, 0);
  assert.equal(await countOpenCandidates(db), 0);

  // The record itself agrees: no open duplicate on either side.
  assert.equal((await getPatientRecord(one, db))?.duplicateCandidates.length, 0);
  assert.equal((await getPatientRecord(survivor, db))?.duplicateCandidates.length, 0);
});

test("a pair whose record was merged away cannot be put back on the list", async () => {
  const { two, survivor, candidate } = await pairAndSomewhereToMerge();
  await dismissCandidate(candidate.id, admin, db);
  await mergePatients(survivor, two, admin, db);

  // Stand in for a row written before `carryForward` closed dismissed pairs:
  // dismissed, with one of its two records already absorbed. The guard in
  // `reopenCandidate` is the backstop for exactly these.
  await db.query(
    "UPDATE duplicate_candidate SET status = 'dismissed' WHERE id = $1",
    [candidate.id],
  );

  const outcome = await reopenCandidate(candidate.id, admin, db);
  assert.deepEqual(outcome, { ok: false, reason: "merged_away" });

  // The point of refusing: an open pair naming an absorbed record would sit
  // in the queue and on the badge for ever. `mergePatients` answers
  // `already_merged` to it, so no administrator could ever clear it.
  assert.equal((await getDuplicateCandidate(candidate.id, db))?.status, "dismissed");
  assert.equal(await countOpenCandidates(db), 0);
  assert.equal((await listDuplicateCandidates({ status: "open" }, db)).total, 0);
});

/* ------------------------------------------------------------------ */
/* Undoing                                                             */
/* ------------------------------------------------------------------ */

test("a merge can be separated again", async () => {
  const { first, second, candidate } = await twoLookalikes();
  await mergePatients(first, second, admin, db);

  const outcome = await unmergePatient(second, admin, db);
  assert.equal(outcome.ok, true);
  assert.equal(outcome.ok && outcome.survivorId, first);

  const separated = await getPatientRecord(second, db);
  assert.equal(separated?.mergedIntoId, null);
  assert.equal(separated?.submissions.length, 1);

  const survivor = await getPatientRecord(first, db);
  assert.equal(survivor?.submissions.length, 1);
  assert.equal(survivor?.mergedFrom.length, 0);

  // Both are back in the lookup, and the pair is a live question again.
  assert.equal((await searchPatients({}, db)).total, 2);
  assert.equal((await getDuplicateCandidate(candidate.id, db))?.status, "open");
});

test("separating does not take back a filled-in phone number", async () => {
  // Stated on screen before anyone confirms a merge: once the survivor has
  // used the number, we no longer know which record it came from, and
  // guessing would be worse than leaving it.
  const bare = await recordContactSubmission(
    { name: "Ngozi Bello", email: "ngozi@example.com", message: "Opening hours?" },
    db,
  );
  const full = await recordAppointmentSubmission(
    {
      name: "Ngozi B",
      phone: "08001234577",
      serviceSlug: "ct",
      consentGiven: true,
    },
    db,
  );

  await mergePatients(bare.patientId, full.patientId, admin, db);
  await unmergePatient(full.patientId, admin, db);

  const survivor = await getPatientRecord(bare.patientId, db);
  assert.equal(survivor?.phone, "+2348001234577");
});

test("separating a record that was never merged is refused", async () => {
  const { first } = await twoLookalikes();
  const outcome = await unmergePatient(first, admin, db);
  assert.equal(outcome.ok === false && outcome.reason, "not_merged");

  const missing = await unmergePatient(
    "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
    admin,
    db,
  );
  assert.equal(missing.ok === false && missing.reason, "unknown");
});

/* ------------------------------------------------------------------ */
/* The audit trail stays free of patient data                          */
/* ------------------------------------------------------------------ */

test("no patient data reaches the audit trail during a review", async () => {
  const { first, second, candidate } = await twoLookalikes();
  await dismissCandidate(candidate.id, admin, db);
  await reopenCandidate(candidate.id, admin, db);
  await mergePatients(first, second, admin, db);
  await unmergePatient(second, admin, db);

  const { rows } = await db.query<{ detail: string }>(
    "SELECT detail::text AS detail FROM audit_event",
  );
  const everything = rows.map((r) => r.detail).join(" ").toLowerCase();

  for (const leak of [
    "chidinma",
    "chidi",
    "eze",
    "shared@example.com",
    "08001234501",
    "8001234599",
    "please call me",
  ]) {
    assert.equal(
      everything.includes(leak),
      false,
      `audit detail contains ${leak}`,
    );
  }
});

/* ------------------------------------------------------------------ */
/* Paging, with a merged record in the set                             */
/* ------------------------------------------------------------------ */

test("the lookup's count and paging exclude absorbed records", async () => {
  // The count query and the results query filter and join separately, so a
  // record that disappears from one and not the other would give a page of
  // 20 inside a total of 21 that can never be reached.
  for (let i = 0; i < 24; i += 1) {
    const n = String(i).padStart(2, "0");
    await recordAppointmentSubmission(
      {
        name: `Filler ${n}`,
        phone: `0800555${n}${n}`,
        email: `filler${n}@example.invalid`,
        serviceSlug: "mri",
        consentGiven: true,
      },
      db,
    );
  }
  const { first, second } = await twoLookalikes();

  const before = await searchPatients({}, db);
  assert.equal(before.total, 26);
  assert.equal(before.pageCount, 2);

  await mergePatients(first, second, admin, db);

  const after = await searchPatients({}, db);
  assert.equal(after.total, 25);
  assert.equal(after.pageCount, 2);
  assert.equal(after.results.length, 20);

  const second_page = await searchPatients({ page: 2 }, db);
  assert.equal(second_page.results.length, 5);
  // No id appears on both pages, and the absorbed record appears on neither.
  const ids = [...after.results, ...second_page.results].map((r) => r.id);
  assert.equal(new Set(ids).size, 25);
  assert.equal(ids.includes(second), false);
});
