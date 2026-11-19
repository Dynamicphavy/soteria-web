/**
 * Staff account management, against a real PostgreSQL (PGlite, in memory).
 *
 * The questions worth answering here are all about what the portal refuses
 * to do: lock the centre out of its own system, leave a disabled account's
 * session working, put a password somewhere it can be read later, or lose the
 * attribution on a former colleague's notes.
 */

import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { createPglite, type Database } from "./client";
import { migrate } from "./migrate";
import {
  anonymiseStaffAccount,
  countActiveAdministrators,
  ERASED_NAME,
  getStaffAccount,
  issueTemporaryPassword,
  listStaffAccounts,
  setStaffAccess,
  setStaffRole,
} from "./staff-accounts";
import { addNote } from "./record";
import { recordAppointmentSubmission } from "./submissions";
import {
  changePassword,
  createStaffUser,
  findStaffUserByEmail,
  loadSession,
  signIn,
  type StaffRole,
} from "../auth/store";
import { accountState } from "../staff/team-policy";

let db: Database;

const PASSPHRASE = "a scratch passphrase one";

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
});

async function account(
  name: string,
  email: string,
  role: StaffRole,
  password = PASSPHRASE,
): Promise<string> {
  const user = await createStaffUser(
    { email, name, role, password, mustChangePassword: false },
    db,
  );
  return user.id;
}

/** An administrator and a receptionist, which is the usual shape. */
async function twoAccounts() {
  const admin = await account(
    "Tunde Manager",
    "tunde@theplacesoteria.org",
    "administrator",
  );
  const staff = await account(
    "Ada Reception",
    "ada@theplacesoteria.org",
    "staff",
  );
  return { admin, staff };
}

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

test("the list puts the people who can act first", async () => {
  const { admin, staff } = await twoAccounts();
  const gone = await account(
    "Zainab Former",
    "zainab@theplacesoteria.org",
    "administrator",
  );
  await setStaffAccess(gone, true, admin, db);

  const ids = (await listStaffAccounts(db)).map((a) => a.id);

  // Access first, administrators before staff within that, then by name.
  // A disabled administrator sorts below an active receptionist, because
  // what an administrator is looking for is who can act.
  assert.deepEqual(ids, [admin, staff, gone]);
});

test("an account reports what it has done, which is why it is kept", async () => {
  const { admin, staff } = await twoAccounts();

  const patient = await recordAppointmentSubmission(
    {
      name: "Chidinma Eze",
      phone: "08001234501",
      email: "chidinma@example.invalid",
      serviceSlug: "mri",
      consentGiven: true,
    },
    db,
  );
  await addNote(patient.patientId, "Rang to confirm the appointment.", staff, db);

  const row = (await getStaffAccount(staff, db))!;
  assert.equal(row.noteCount, 1);
  assert.equal(row.activeSessions, 0);
  assert.equal(accountState(row), "active");

  const stillNothing = (await getStaffAccount(admin, db))!;
  assert.equal(stillNothing.noteCount, 0);
});

test("a new account reads as waiting, not as active", async () => {
  // A temporary password that has never been used is a different state from
  // one somebody is being asked to replace.
  const id = (
    await createStaffUser(
      {
        email: "new@theplacesoteria.org",
        name: "Nneka New",
        role: "staff",
        password: PASSPHRASE,
        mustChangePassword: true,
      },
      db,
    )
  ).id;

  assert.equal(accountState((await getStaffAccount(id, db))!), "awaiting_password");
});

/* ------------------------------------------------------------------ */
/* Roles                                                               */
/* ------------------------------------------------------------------ */

test("a receptionist can be promoted and demoted again", async () => {
  const { admin, staff } = await twoAccounts();

  assert.deepEqual(await setStaffRole(staff, "administrator", admin, db), {
    ok: true,
  });
  assert.equal((await getStaffAccount(staff, db))!.role, "administrator");
  assert.equal(await countActiveAdministrators(db), 2);

  assert.deepEqual(await setStaffRole(staff, "staff", admin, db), { ok: true });
  assert.equal((await getStaffAccount(staff, db))!.role, "staff");
});

test("setting the role it already has changes nothing and says so", async () => {
  const { admin, staff } = await twoAccounts();
  assert.deepEqual(await setStaffRole(staff, "staff", admin, db), {
    ok: false,
    reason: "unchanged",
  });
});

test("the last administrator cannot be demoted", async () => {
  const { admin } = await twoAccounts();

  assert.deepEqual(await setStaffRole(admin, "staff", admin, db), {
    ok: false,
    reason: "last_administrator",
  });
  assert.equal((await getStaffAccount(admin, db))!.role, "administrator");
});

test("the last administrator cannot have access taken away", async () => {
  const { admin } = await twoAccounts();

  assert.deepEqual(await setStaffAccess(admin, true, admin, db), {
    ok: false,
    reason: "last_administrator",
  });
  assert.equal((await getStaffAccount(admin, db))!.disabledAt, null);
});

test("once there are two administrators, either can be demoted", async () => {
  const { admin, staff } = await twoAccounts();
  await setStaffRole(staff, "administrator", admin, db);

  assert.deepEqual(await setStaffRole(admin, "staff", staff, db), { ok: true });
  assert.equal(await countActiveAdministrators(db), 1);
});

test("the database refuses to lose the last administrator even without us", async () => {
  // The backstop from 0006. Application code checks first so the screen can
  // say something civil, but a maintenance script or a hand-written UPDATE
  // must not be able to lock the centre out either.
  const { admin } = await twoAccounts();

  await assert.rejects(
    () =>
      db.query("UPDATE staff_user SET role = 'staff' WHERE id = $1", [admin]),
    /last active administrator/,
  );

  await assert.rejects(
    () =>
      db.query("UPDATE staff_user SET disabled_at = now() WHERE id = $1", [
        admin,
      ]),
    /last active administrator/,
  );
});

test("that backstop does not get in the way of an ordinary change", async () => {
  // The trigger fires only on the two changes that can remove the last
  // administrator. If it fired on every UPDATE, a centre that happened to
  // have no administrator at all could not change a password or sign in.
  const staff = await account("Ada Reception", "ada@theplacesoteria.org", "staff");
  assert.equal(await countActiveAdministrators(db), 0);

  await db.query(
    "UPDATE staff_user SET password_hash = 'scrypt$x', name = 'Ada R' WHERE id = $1",
    [staff],
  );

  const admin = await account("Tunde", "tunde@theplacesoteria.org", "administrator");
  // Renaming the sole administrator is not demoting it.
  await db.query("UPDATE staff_user SET name = 'Tunde M' WHERE id = $1", [admin]);
  assert.equal((await getStaffAccount(admin, db))!.name, "Tunde M");
});

/* ------------------------------------------------------------------ */
/* Access                                                              */
/* ------------------------------------------------------------------ */

test("taking access away ends the session they are holding", async () => {
  const { admin, staff } = await twoAccounts();

  const signedIn = await signIn("ada@theplacesoteria.org", PASSPHRASE, db);
  assert.equal(signedIn.ok, true);
  const token = signedIn.ok ? signedIn.token : "";
  assert.ok(await loadSession(token, db));
  assert.equal((await getStaffAccount(staff, db))!.activeSessions, 1);

  assert.deepEqual(await setStaffAccess(staff, true, admin, db), { ok: true });

  // Not on the next cookie expiry — now.
  assert.equal(await loadSession(token, db), null);
  const row = (await getStaffAccount(staff, db))!;
  assert.equal(row.activeSessions, 0);
  assert.ok(row.disabledAt);
  assert.equal(accountState(row), "disabled");
});

test("a disabled account cannot sign in, and can be let back in", async () => {
  const { admin, staff } = await twoAccounts();
  await setStaffAccess(staff, true, admin, db);

  const refused = await signIn("ada@theplacesoteria.org", PASSPHRASE, db);
  assert.deepEqual(refused, { ok: false, reason: "disabled" });

  assert.deepEqual(await setStaffAccess(staff, false, admin, db), { ok: true });
  assert.equal((await getStaffAccount(staff, db))!.disabledAt, null);
  assert.equal((await signIn("ada@theplacesoteria.org", PASSPHRASE, db)).ok, true);
});

/* ------------------------------------------------------------------ */
/* Passwords                                                           */
/* ------------------------------------------------------------------ */

test("a new password replaces the old one and ends every session", async () => {
  const { admin, staff } = await twoAccounts();

  const before = await signIn("ada@theplacesoteria.org", PASSPHRASE, db);
  const oldToken = before.ok ? before.token : "";

  const issued = await issueTemporaryPassword(staff, admin, db);
  assert.equal(issued.ok, true);
  const password = issued.ok ? issued.password : "";
  assert.ok(password.length > 0);

  // The session that was open is gone, the old password no longer works, and
  // the new one does.
  assert.equal(await loadSession(oldToken, db), null);
  assert.deepEqual(await signIn("ada@theplacesoteria.org", PASSPHRASE, db), {
    ok: false,
    reason: "invalid",
  });

  const after = await signIn("ada@theplacesoteria.org", password, db);
  assert.equal(after.ok, true);
  // And it is not theirs until they replace it.
  assert.equal(after.ok && after.user.mustChangePassword, true);
});

test("an issued password is nowhere in the database in readable form", async () => {
  const { admin, staff } = await twoAccounts();

  const issued = await issueTemporaryPassword(staff, admin, db);
  const password = issued.ok ? issued.password : "";

  // Not in the audit trail, not in the account row, not anywhere a backup
  // would pick it up.
  const { rows: audit } = await db.query<{ blob: string }>(
    "SELECT coalesce(string_agg(detail::text, ' '), '') AS blob FROM audit_event",
  );
  assert.equal(audit[0].blob.includes(password), false);

  const { rows: user } = await db.query<{ blob: string }>(
    `SELECT name || ' ' || email || ' ' || password_hash AS blob
       FROM staff_user WHERE id = $1`,
    [staff],
  );
  assert.equal(user[0].blob.includes(password), false);
});

test("the whole journey after a password is issued", async () => {
  // The sequence the portal's one guard exemption exists for: an
  // administrator issues a password, the person signs in with it, and
  // changing it is the only thing they can do until they have. If this broke,
  // an account would be shut out of the portal permanently.
  const { admin, staff } = await twoAccounts();

  const issued = await issueTemporaryPassword(staff, admin, db);
  const temporary = issued.ok ? issued.password : "";

  // Signing in works, and says the password is not theirs yet.
  const first = await signIn("ada@theplacesoteria.org", temporary, db);
  assert.equal(first.ok, true);
  assert.equal(first.ok && first.user.mustChangePassword, true);
  const token = first.ok ? first.token : "";
  assert.equal((await loadSession(token, db))?.user.mustChangePassword, true);

  // The current password is still required, even mid-forced-change: it is
  // what stops somebody at an unattended desk taking the account.
  assert.deepEqual(
    await changePassword(staff, "not the right one", "a phrase of their own", db),
    { ok: false, reason: "wrong-password" },
  );

  // And the real change clears the flag without ending the session doing it.
  assert.deepEqual(
    await changePassword(
      staff,
      temporary,
      "a phrase of their own",
      db,
      (await loadSession(token, db))!.id,
    ),
    { ok: true },
  );

  const session = await loadSession(token, db);
  assert.equal(session?.user.mustChangePassword, false);
  assert.equal(accountState((await getStaffAccount(staff, db))!), "active");

  // The old password is spent, the new one works.
  assert.equal((await signIn("ada@theplacesoteria.org", temporary, db)).ok, false);
  assert.equal(
    (await signIn("ada@theplacesoteria.org", "a phrase of their own", db)).ok,
    true,
  );
});

test("two issued passwords are not the same password", async () => {
  const { admin, staff } = await twoAccounts();
  const first = await issueTemporaryPassword(staff, admin, db);
  const second = await issueTemporaryPassword(staff, admin, db);
  assert.notEqual(
    first.ok ? first.password : "a",
    second.ok ? second.password : "a",
  );
});

/* ------------------------------------------------------------------ */
/* Erasing a former colleague's identity                               */
/* ------------------------------------------------------------------ */

test("erasing overwrites the identity and keeps the attribution", async () => {
  const { admin, staff } = await twoAccounts();

  const patient = await recordAppointmentSubmission(
    {
      name: "Chidinma Eze",
      phone: "08001234501",
      email: "chidinma@example.invalid",
      serviceSlug: "mri",
      consentGiven: true,
    },
    db,
  );
  const note = await addNote(
    patient.patientId,
    "Rang to confirm the appointment.",
    staff,
    db,
  );

  await setStaffAccess(staff, true, admin, db);
  assert.deepEqual(await anonymiseStaffAccount(staff, admin, db), { ok: true });

  const row = (await getStaffAccount(staff, db))!;
  assert.equal(row.name, ERASED_NAME);
  assert.match(row.email, /@erased\.invalid$/);
  assert.ok(row.anonymisedAt);
  assert.equal(accountState(row), "erased");

  // Their name is gone from the account; the note they wrote is not, and it
  // is still attributed to this one row.
  assert.equal(await findStaffUserByEmail("ada@theplacesoteria.org", db), null);
  const { rows } = await db.query<{ author_user_id: string; body: string }>(
    "SELECT author_user_id, body FROM patient_note WHERE id = $1",
    [note],
  );
  assert.equal(rows[0].author_user_id, staff);
  assert.equal(rows[0].body, "Rang to confirm the appointment.");
  assert.equal(row.noteCount, 1);
});

test("erasing is refused while the account still has access", async () => {
  const { admin, staff } = await twoAccounts();

  assert.deepEqual(await anonymiseStaffAccount(staff, admin, db), {
    ok: false,
    reason: "still_active",
  });
  assert.equal((await getStaffAccount(staff, db))!.name, "Ada Reception");
});

test("an erased account cannot be brought back", async () => {
  const { admin, staff } = await twoAccounts();
  await setStaffAccess(staff, true, admin, db);
  await anonymiseStaffAccount(staff, admin, db);

  assert.deepEqual(await setStaffAccess(staff, false, admin, db), {
    ok: false,
    reason: "erased",
  });
  assert.deepEqual(await setStaffRole(staff, "administrator", admin, db), {
    ok: false,
    reason: "erased",
  });
  assert.deepEqual(await issueTemporaryPassword(staff, admin, db), {
    ok: false,
    reason: "erased",
  });
  assert.deepEqual(await anonymiseStaffAccount(staff, admin, db), {
    ok: false,
    reason: "unchanged",
  });
});

test("two erased accounts do not collide on their placeholder address", async () => {
  const { admin } = await twoAccounts();
  const one = await account("One Gone", "one@theplacesoteria.org", "staff");
  const two = await account("Two Gone", "two@theplacesoteria.org", "staff");

  for (const id of [one, two]) {
    await setStaffAccess(id, true, admin, db);
    assert.deepEqual(await anonymiseStaffAccount(id, admin, db), { ok: true });
  }

  const emails = [
    (await getStaffAccount(one, db))!.email,
    (await getStaffAccount(two, db))!.email,
  ];
  assert.notEqual(emails[0], emails[1]);
});

/* ------------------------------------------------------------------ */
/* The audit trail                                                     */
/* ------------------------------------------------------------------ */

test("every change is recorded, and none of it carries an identity", async () => {
  const { admin, staff } = await twoAccounts();

  await setStaffRole(staff, "administrator", admin, db);
  await setStaffRole(staff, "staff", admin, db);
  await issueTemporaryPassword(staff, admin, db);
  await setStaffAccess(staff, true, admin, db);
  await setStaffAccess(staff, false, admin, db);
  await setStaffAccess(staff, true, admin, db);
  await anonymiseStaffAccount(staff, admin, db);

  const { rows } = await db.query<{ action: string; detail: string }>(
    `SELECT action, detail::text AS detail
       FROM audit_event
      WHERE entity_id = $1
      ORDER BY occurred_at, id`,
    [staff],
  );

  assert.deepEqual(
    rows.map((r) => r.action),
    [
      "staff.invited",
      "staff.role_changed",
      "staff.role_changed",
      "staff.password_issued",
      "staff.disabled",
      "staff.enabled",
      "staff.disabled",
      "staff.anonymised",
    ],
  );

  // The actor is on every one of them, and the detail says what changed
  // without saying who it was.
  const blob = rows.map((r) => r.detail).join(" ");
  for (const identity of ["Ada", "ada@theplacesoteria.org", "Reception"]) {
    assert.equal(
      blob.includes(identity),
      false,
      `audit detail should not contain ${identity}`,
    );
  }

  const { rows: actors } = await db.query<{ count: string }>(
    `SELECT count(*)::text AS count
       FROM audit_event
      WHERE entity_id = $1 AND action <> 'staff.invited'
        AND actor_user_id <> $2`,
    [staff, admin],
  );
  assert.equal(actors[0].count, "0");
});
