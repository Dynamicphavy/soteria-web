/**
 * One patient's record, with authorisation and auditing attached.
 *
 * `src/lib/db/record.ts` holds the queries and knows nothing about who is
 * asking. This is the layer that does. Portal pages and server actions call
 * only this.
 */

import { getDb } from "../db/client";
import { recordAudit } from "../db/audit";
import { getPatientRecord, type PatientNote, type PatientRecord } from "../db/patients";
import type { FollowUpStatus } from "../db/search-terms";
import { noteProblem } from "./note-policy";
import {
  addNote,
  deleteNote,
  editNote,
  getNote,
  getPatientHistory,
  setFollowUpStatus,
  type HistoryEntry,
  type StatusChange,
} from "../db/record";
import { hasRole } from "../auth/roles";
import type { StaffSession } from "../auth/store";

export type FullRecord = PatientRecord & { history: HistoryEntry[] };

/**
 * Loads a record and notes that it was looked at.
 *
 * Returns null for an unknown id — the caller turns that into a 404. Nothing
 * here distinguishes "no such patient" from "not allowed", because the guard
 * has already established that the caller is staff.
 */
export async function viewPatientRecord(
  session: StaffSession,
  patientId: string,
): Promise<FullRecord | null> {
  if (!isUuid(patientId)) return null;

  const db = await getDb();
  const record = await getPatientRecord(patientId, db);
  if (!record) return null;

  // The whole group's history: a merged record's past happened under its own
  // id, and losing it at the merge would defeat the point of keeping it.
  const history = await getPatientHistory(record.groupIds, db);

  // Opening someone's contact details is the sensitive act the brief asks to
  // be accountable for, so it is recorded every time — with the id only,
  // never the name.
  await recordAudit(db, {
    action: "patient.viewed",
    actorUserId: session.user.id,
    entityType: "patient",
    entityId: patientId,
    detail: { submissions: record.submissions.length },
  });

  return { ...record, history };
}

/**
 * A patient id has to look like a UUID before it reaches a query.
 *
 * Postgres would reject anything else anyway, but it would do it by throwing,
 * which turns a mistyped URL into a 500 instead of a 404.
 */
export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

/* ------------------------------------------------------------------ */
/* Who may change a note                                               */
/* ------------------------------------------------------------------ */

/**
 * The author, or an administrator.
 *
 * Any member of staff can *read* the notes — they are shared working notes,
 * and a colleague needs to see what was agreed with a patient. Rewriting
 * somebody else's words is different, so that is the author's own or an
 * administrator's.
 */
export function canEditNote(
  session: StaffSession,
  note: Pick<PatientNote, "authorUserId">,
): boolean {
  if (hasRole(session.user.role, "administrator")) return true;
  return note.authorUserId !== null && note.authorUserId === session.user.id;
}

/* ------------------------------------------------------------------ */
/* Mutations                                                           */
/* ------------------------------------------------------------------ */

export type MutationResult =
  | { ok: true; message?: string }
  | { ok: false; message: string };

export async function changeFollowUp(
  session: StaffSession,
  patientId: string,
  status: FollowUpStatus,
): Promise<MutationResult & { change?: StatusChange }> {
  if (!isUuid(patientId)) return { ok: false, message: "No such record." };

  const db = await getDb();
  const change = await setFollowUpStatus(patientId, status, session.user.id, db);

  if (!change) return { ok: false, message: "No such record." };
  if (!change.changed) return { ok: true };

  return { ok: true, change, message: "Follow-up status updated." };
}

export async function writeNote(
  session: StaffSession,
  patientId: string,
  body: string,
): Promise<MutationResult> {
  if (!isUuid(patientId)) return { ok: false, message: "No such record." };

  const problem = noteProblem(body);
  if (problem) return { ok: false, message: problem };

  const db = await getDb();
  const record = await getPatientRecord(patientId, db);
  if (!record) return { ok: false, message: "No such record." };

  await addNote(patientId, body, session.user.id, db);
  return { ok: true, message: "Note added." };
}

export async function reviseNote(
  session: StaffSession,
  noteId: string,
  body: string,
): Promise<MutationResult & { patientId?: string }> {
  if (!isUuid(noteId)) return { ok: false, message: "No such note." };

  const problem = noteProblem(body);
  if (problem) return { ok: false, message: problem };

  const db = await getDb();
  const note = await getNote(noteId, db);
  if (!note || note.deletedAt) return { ok: false, message: "No such note." };

  if (!canEditNote(session, note)) {
    return {
      ok: false,
      message: "Only the person who wrote a note, or an administrator, can change it.",
      patientId: note.patientId,
    };
  }

  const changed = await editNote(noteId, body, session.user.id, db);
  return {
    ok: true,
    patientId: note.patientId,
    message: changed ? "Note updated." : undefined,
  };
}

export async function withdrawNote(
  session: StaffSession,
  noteId: string,
): Promise<MutationResult & { patientId?: string }> {
  if (!isUuid(noteId)) return { ok: false, message: "No such note." };

  const db = await getDb();
  const note = await getNote(noteId, db);
  if (!note || note.deletedAt) return { ok: false, message: "No such note." };

  if (!canEditNote(session, note)) {
    return {
      ok: false,
      message: "Only the person who wrote a note, or an administrator, can remove it.",
      patientId: note.patientId,
    };
  }

  await deleteNote(noteId, session.user.id, db);
  return { ok: true, patientId: note.patientId, message: "Note withdrawn." };
}
