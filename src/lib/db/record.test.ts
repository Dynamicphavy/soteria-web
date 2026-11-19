/**
 * Follow-up status, notes, note revisions and the change history, against a
 * real PostgreSQL (PGlite, in memory).
 */

import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { createPglite, type Database } from "./client";
import { migrate } from "./migrate";
import { getPatientRecord } from "./patients";
import { recordAppointmentSubmission } from "./submissions";
import { createStaffUser } from "../auth/store";
import {
  addNote,
  countNoteRevisions,
  deleteNote,
  editNote,
  getNote,
  getPatientHistory,
  setFollowUpStatus,
} from "./record";

let db: Database;
let patientId: string;
let ada: string;
let tunde: string;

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

  const submission = await recordAppointmentSubmission(
    {
      name: "Adaeze Okonkwo",
      phone: "08001234501",
      email: "adaeze@example.com",
      serviceSlug: "mri",
      preferredDate: "2026-12-01",
      consentGiven: true,
    },
    db,
  );
  patientId = submission.patientId;

  ada = (
    await createStaffUser(
      {
        email: "ada@theplacesoteria.org",
        name: "Ada Receptionist",
        role: "staff",
        password: "a scratch passphrase one",
      },
      db,
    )
  ).id;

  tunde = (
    await createStaffUser(
      {
        email: "tunde@theplacesoteria.org",
        name: "Tunde Manager",
        role: "administrator",
        password: "a scratch passphrase two",
      },
      db,
    )
  ).id;
});

/* ------------------------------------------------------------------ */
/* Follow-up status                                                    */
/* ------------------------------------------------------------------ */

test("a new record starts as New", async () => {
  const record = await getPatientRecord(patientId, db);
  assert.equal(record?.status, "new");
});

test("changing the status records what it changed from", async () => {
  const change = await setFollowUpStatus(patientId, "contacted", ada, db);
  assert.deepEqual(change, { changed: true, from: "new", to: "contacted" });

  const record = await getPatientRecord(patientId, db);
  assert.equal(record?.status, "contacted");
  assert.equal(record?.statusUpdatedByUserId, ada);
  assert.equal(record?.statusUpdatedByName, "Ada Receptionist");
  assert.ok(record?.statusUpdatedAt);
});

test("setting the same status again is not treated as a change", async () => {
  await setFollowUpStatus(patientId, "contacted", ada, db);
  const again = await setFollowUpStatus(patientId, "contacted", ada, db);

  assert.deepEqual(again, { changed: false, from: "contacted", to: "contacted" });

  // …and does not leave "Contacted → Contacted" in the history.
  const history = await getPatientHistory(patientId, db);
  const changes = history.filter((h) => h.action === "follow_up.changed");
  assert.equal(changes.length, 1);
});

test("the status of an unknown patient cannot be set", async () => {
  const result = await setFollowUpStatus(
    "00000000-0000-0000-0000-000000000000",
    "resolved",
    ada,
    db,
  );
  assert.equal(result, null);
});

test("the database refuses a status outside the four", async () => {
  await assert.rejects(() =>
    db.query(
      "INSERT INTO patient_follow_up (patient_id, status) VALUES ($1, 'archived')",
      [patientId],
    ),
  );
});

/* ------------------------------------------------------------------ */
/* Notes                                                               */
/* ------------------------------------------------------------------ */

test("a note is attributed to whoever wrote it", async () => {
  await addNote(patientId, "Rang back; happy to come Thursday.", ada, db);

  const record = await getPatientRecord(patientId, db);
  assert.equal(record?.notes.length, 1);
  assert.equal(record?.notes[0].body, "Rang back; happy to come Thursday.");
  assert.equal(record?.notes[0].authorUserId, ada);
  assert.equal(record?.notes[0].authorName, "Ada Receptionist");
  assert.equal(record?.notes[0].edited, false);
});

test("notes are trimmed on the way in", async () => {
  await addNote(patientId, "   Needs an interpreter.  \n", ada, db);
  const record = await getPatientRecord(patientId, db);
  assert.equal(record?.notes[0].body, "Needs an interpreter.");
});

test("editing a note keeps what it said before", async () => {
  const noteId = await addNote(patientId, "Says she may be pregnant.", ada, db);

  const changed = await editNote(
    noteId,
    "Confirmed pregnant — 14 weeks. MRI only, no CT.",
    tunde,
    db,
  );
  assert.equal(changed, true);

  const note = await getNote(noteId, db);
  assert.equal(note?.body, "Confirmed pregnant — 14 weeks. MRI only, no CT.");

  // The earlier wording survives, with who replaced it.
  const { rows } = await db.query<{ body: string; edited_by_user_id: string }>(
    "SELECT body, edited_by_user_id FROM patient_note_revision WHERE note_id = $1",
    [noteId],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].body, "Says she may be pregnant.");
  assert.equal(rows[0].edited_by_user_id, tunde);
});

test("an edited note is marked as edited", async () => {
  const noteId = await addNote(patientId, "First wording.", ada, db);
  await editNote(noteId, "Second wording.", ada, db);

  const record = await getPatientRecord(patientId, db);
  assert.equal(record?.notes[0].edited, true);

  const counts = await countNoteRevisions([noteId], db);
  assert.equal(counts.get(noteId), 1);
});

test("an edit that changes nothing is not recorded", async () => {
  const noteId = await addNote(patientId, "Unchanged.", ada, db);
  assert.equal(await editNote(noteId, "Unchanged.", ada, db), false);
  assert.equal(await editNote(noteId, "  Unchanged.  ", ada, db), false);

  const counts = await countNoteRevisions([noteId], db);
  assert.equal(counts.get(noteId), undefined);
});

test("note revisions cannot be rewritten or deleted", async () => {
  const noteId = await addNote(patientId, "Original.", ada, db);
  await editNote(noteId, "Replaced.", ada, db);

  await assert.rejects(
    () => db.query("UPDATE patient_note_revision SET body = 'tampered'"),
    /append-only/,
  );
  await assert.rejects(
    () => db.query("DELETE FROM patient_note_revision"),
    /append-only/,
  );
});

test("withdrawing a note hides it but keeps the row", async () => {
  const noteId = await addNote(patientId, "Written in error.", ada, db);
  assert.equal(await deleteNote(noteId, ada, db), true);

  const record = await getPatientRecord(patientId, db);
  assert.equal(record?.notes.length, 0);

  // Still there, so the history can say it existed and was withdrawn.
  const note = await getNote(noteId, db);
  assert.ok(note);
  assert.ok(note.deletedAt);
});

test("a withdrawn note cannot be withdrawn or edited again", async () => {
  const noteId = await addNote(patientId, "Gone.", ada, db);
  await deleteNote(noteId, ada, db);

  assert.equal(await deleteNote(noteId, ada, db), false);
  assert.equal(await editNote(noteId, "Back again.", ada, db), false);
});

test("notes come back newest first", async () => {
  await addNote(patientId, "First.", ada, db);
  await addNote(patientId, "Second.", ada, db);
  await addNote(patientId, "Third.", ada, db);

  const record = await getPatientRecord(patientId, db);
  assert.deepEqual(
    record?.notes.map((n) => n.body),
    ["Third.", "Second.", "First."],
  );
});

test("an account that has acted cannot be deleted", async () => {
  await addNote(patientId, "Written by someone who later left.", ada, db);

  // Deliberate: the audit trail is append-only, so an actor cannot be
  // unpicked from it. Removing access is `disabled_at`, not DELETE.
  await assert.rejects(
    () => db.query("DELETE FROM staff_user WHERE id = $1", [ada]),
    /audit_event|foreign key|violates/i,
  );
});

test("disabling an account leaves their notes attributed", async () => {
  await addNote(patientId, "Written by someone who later left.", ada, db);
  await db.query("UPDATE staff_user SET disabled_at = now() WHERE id = $1", [ada]);

  const record = await getPatientRecord(patientId, db);
  assert.equal(record?.notes.length, 1);
  assert.equal(record?.notes[0].authorUserId, ada);
  assert.equal(record?.notes[0].authorName, "Ada Receptionist");
});

test("anonymising an account keeps the note attached to one actor", async () => {
  // What erasing a former employee's identity actually looks like: overwrite
  // the row, do not delete it, so attribution stays in one piece.
  const noteId = await addNote(patientId, "Still here.", ada, db);
  await db.query(
    `UPDATE staff_user
        SET name = 'Former member of staff',
            email = concat('removed+', id::text, '@invalid'),
            disabled_at = now()
      WHERE id = $1`,
    [ada],
  );

  const record = await getPatientRecord(patientId, db);
  assert.equal(record?.notes[0].body, "Still here.");
  assert.equal(record?.notes[0].authorName, "Former member of staff");
  assert.ok(await getNote(noteId, db));
});

/* ------------------------------------------------------------------ */
/* Change history                                                      */
/* ------------------------------------------------------------------ */

test("the history gathers everything that happened to the record", async () => {
  await setFollowUpStatus(patientId, "in_progress", ada, db);
  const noteId = await addNote(patientId, "Left a voicemail.", ada, db);
  await editNote(noteId, "Left a voicemail; will try again tomorrow.", ada, db);
  await deleteNote(noteId, tunde, db);

  const history = await getPatientHistory(patientId, db);
  const actions = history.map((h) => h.action);

  // Newest first, and the submission that created the record is in there too.
  assert.deepEqual(actions, [
    "note.deleted",
    "note.edited",
    "note.added",
    "follow_up.changed",
    "submission.received",
    "patient.created",
  ]);
});

test("the history names who did what, and the website when nobody did", async () => {
  await setFollowUpStatus(patientId, "contacted", tunde, db);
  const history = await getPatientHistory(patientId, db);

  const change = history.find((h) => h.action === "follow_up.changed");
  assert.equal(change?.actorName, "Tunde Manager");
  assert.deepEqual(change?.detail, { from: "new", to: "contacted" });

  // A form submission has no staff actor.
  const submission = history.find((h) => h.action === "submission.received");
  assert.equal(submission?.actorName, null);
});

test("the history leaves out views and searches", async () => {
  await db.query(
    `INSERT INTO audit_event (actor_user_id, action, entity_type, entity_id, detail)
     VALUES ($1, 'patient.viewed', 'patient', $2, '{}'::jsonb),
            ($1, 'patient.searched', NULL, NULL, '{}'::jsonb)`,
    [ada, patientId],
  );

  const history = await getPatientHistory(patientId, db);
  assert.ok(!history.some((h) => h.action === "patient.viewed"));
  assert.ok(!history.some((h) => h.action === "patient.searched"));
});

test("the history contains no patient details", async () => {
  await setFollowUpStatus(patientId, "resolved", ada, db);
  await addNote(patientId, "Phoned 0800 123 4501 and spoke to Adaeze.", ada, db);

  const history = await getPatientHistory(patientId, db);
  const serialised = JSON.stringify(history);

  for (const leak of ["Adaeze", "Okonkwo", "0800", "adaeze@example.com"]) {
    assert.ok(!serialised.includes(leak), `history leaked ${leak}`);
  }
});

test("one patient's history does not include another's", async () => {
  const other = await recordAppointmentSubmission(
    {
      name: "Tunde Adeyemi",
      phone: "08001234599",
      serviceSlug: "ct",
      preferredDate: "2026-12-02",
      consentGiven: true,
    },
    db,
  );

  await addNote(patientId, "Belongs to Ada's record.", ada, db);
  await setFollowUpStatus(other.patientId, "resolved", ada, db);

  const mine = await getPatientHistory(patientId, db);
  const theirs = await getPatientHistory(other.patientId, db);

  assert.ok(mine.some((h) => h.action === "note.added"));
  assert.ok(!theirs.some((h) => h.action === "note.added"));
  assert.ok(theirs.some((h) => h.action === "follow_up.changed"));
  assert.ok(!mine.some((h) => h.action === "follow_up.changed"));
});
