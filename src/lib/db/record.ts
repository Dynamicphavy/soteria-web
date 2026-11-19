/**
 * Writes against one patient's record: follow-up status and staff notes,
 * plus the change history that reads them back.
 *
 * No authorisation here and no `next/*` imports — that is the caller's job
 * (`src/lib/staff/record.ts`), which keeps all of this testable against a
 * real database with no request in flight.
 */

import { getDb, type Database, type Queryable } from "./client";
import { recordAudit } from "./audit";
import type { FollowUpStatus } from "./search-terms";

// Re-exported so existing importers keep working; the definition lives in a
// module with no imports, so client components can use it too.
export { MAX_NOTE_LENGTH, noteProblem } from "../staff/note-policy";

/* ------------------------------------------------------------------ */
/* Follow-up status                                                    */
/* ------------------------------------------------------------------ */

export type StatusChange = {
  changed: boolean;
  from: FollowUpStatus;
  to: FollowUpStatus;
};

/**
 * Sets the follow-up status, recording what it changed from.
 *
 * Returns `changed: false` when it was already that status, so a double-click
 * or a re-submitted form does not fill the history with "New → New".
 */
export async function setFollowUpStatus(
  patientId: string,
  status: FollowUpStatus,
  actorUserId: string,
  db?: Database,
): Promise<StatusChange | null> {
  const database = db ?? (await getDb());

  return database.transaction(async (tx) => {
    const { rows: existing } = await tx.query<{ status: FollowUpStatus }>(
      `SELECT COALESCE(f.status, 'new') AS status
         FROM patient p
         LEFT JOIN patient_follow_up f ON f.patient_id = p.id
        WHERE p.id = $1
          FOR UPDATE OF p`,
      [patientId],
    );

    if (!existing[0]) return null;
    const from = existing[0].status;

    if (from === status) return { changed: false, from, to: status };

    await tx.query(
      `INSERT INTO patient_follow_up (patient_id, status, updated_at, updated_by_user_id)
       VALUES ($1, $2, now(), $3)
       ON CONFLICT (patient_id) DO UPDATE
         SET status = $2, updated_at = now(), updated_by_user_id = $3`,
      [patientId, status, actorUserId],
    );

    await recordAudit(tx, {
      action: "follow_up.changed",
      actorUserId,
      entityType: "patient",
      entityId: patientId,
      // Statuses are operational, not personal. Safe to record, and the
      // whole point of the entry.
      detail: { from, to: status },
    });

    return { changed: true, from, to: status };
  });
}

/* ------------------------------------------------------------------ */
/* Notes                                                               */
/* ------------------------------------------------------------------ */

export type NoteRow = {
  id: string;
  patientId: string;
  authorUserId: string | null;
  body: string;
  deletedAt: Date | null;
};

export async function getNote(
  noteId: string,
  db?: Queryable,
): Promise<NoteRow | null> {
  const database = db ?? (await getDb());
  const { rows } = await database.query<{
    id: string;
    patient_id: string;
    author_user_id: string | null;
    body: string;
    deleted_at: Date | null;
  }>(
    `SELECT id, patient_id, author_user_id, body, deleted_at
       FROM patient_note WHERE id = $1`,
    [noteId],
  );

  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    patientId: row.patient_id,
    authorUserId: row.author_user_id,
    body: row.body,
    deletedAt: row.deleted_at ? new Date(row.deleted_at) : null,
  };
}

export async function addNote(
  patientId: string,
  body: string,
  actorUserId: string,
  db?: Database,
): Promise<string> {
  const database = db ?? (await getDb());

  return database.transaction(async (tx) => {
    const { rows } = await tx.query<{ id: string }>(
      `INSERT INTO patient_note (patient_id, author_user_id, body)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [patientId, actorUserId, body.trim()],
    );

    const noteId = rows[0].id;

    await recordAudit(tx, {
      action: "note.added",
      actorUserId,
      entityType: "note",
      entityId: noteId,
      // `patientId` so the note shows up in that patient's history. The note
      // text itself never goes in here.
      detail: { patientId, characters: body.trim().length },
    });

    return noteId;
  });
}

/**
 * Edits a note, keeping what it said before in `patient_note_revision`.
 *
 * Returns false when there was nothing to edit or the text is unchanged.
 */
export async function editNote(
  noteId: string,
  body: string,
  actorUserId: string,
  db?: Database,
): Promise<boolean> {
  const database = db ?? (await getDb());

  return database.transaction(async (tx) => {
    const { rows } = await tx.query<{
      patient_id: string;
      body: string;
      deleted_at: Date | null;
    }>(
      `SELECT patient_id, body, deleted_at
         FROM patient_note WHERE id = $1 FOR UPDATE`,
      [noteId],
    );

    const existing = rows[0];
    if (!existing || existing.deleted_at !== null) return false;

    const next = body.trim();
    if (next === existing.body) return false;

    // The old wording first, then the new one. If anything fails in between,
    // the transaction takes both back.
    await tx.query(
      `INSERT INTO patient_note_revision (note_id, body, edited_by_user_id)
       VALUES ($1, $2, $3)`,
      [noteId, existing.body, actorUserId],
    );

    await tx.query(
      "UPDATE patient_note SET body = $2, updated_at = now() WHERE id = $1",
      [noteId, next],
    );

    await recordAudit(tx, {
      action: "note.edited",
      actorUserId,
      entityType: "note",
      entityId: noteId,
      detail: { patientId: existing.patient_id, characters: next.length },
    });

    return true;
  });
}

/**
 * Withdraws a note.
 *
 * Soft delete: the row stays, so the history keeps saying a note was written
 * and then withdrawn, by whom, and when. A note vanishing without trace is
 * not something a record system should allow.
 */
export async function deleteNote(
  noteId: string,
  actorUserId: string,
  db?: Database,
): Promise<boolean> {
  const database = db ?? (await getDb());

  return database.transaction(async (tx) => {
    const { rows } = await tx.query<{ patient_id: string }>(
      `UPDATE patient_note
          SET deleted_at = now(), updated_at = now()
        WHERE id = $1 AND deleted_at IS NULL
        RETURNING patient_id`,
      [noteId],
    );

    if (!rows[0]) return false;

    await recordAudit(tx, {
      action: "note.deleted",
      actorUserId,
      entityType: "note",
      entityId: noteId,
      detail: { patientId: rows[0].patient_id },
    });

    return true;
  });
}

/** How many times a note has been edited, for the "edited" marker. */
export async function countNoteRevisions(
  noteIds: readonly string[],
  db?: Queryable,
): Promise<Map<string, number>> {
  if (noteIds.length === 0) return new Map();

  const database = db ?? (await getDb());
  const { rows } = await database.query<{ note_id: string; n: string }>(
    `SELECT note_id, count(*)::text AS n
       FROM patient_note_revision
      WHERE note_id = ANY($1::uuid[])
      GROUP BY note_id`,
    [noteIds],
  );

  return new Map(rows.map((r) => [r.note_id, Number(r.n)]));
}

/* ------------------------------------------------------------------ */
/* Change history                                                      */
/* ------------------------------------------------------------------ */

export type HistoryEntry = {
  id: string;
  action: string;
  occurredAt: Date;
  /** Null for things the public did, e.g. submitting a form. */
  actorName: string | null;
  detail: Record<string, unknown>;
};

/**
 * Everything that has happened to this record.
 *
 * Reads the audit trail two ways, because not every event hangs off the
 * patient directly: a submission or a note is its own entity and carries
 * `detail.patientId`.
 *
 * Views and searches are deliberately left out. They are recorded — see
 * `audit_event` — but this is a history of *changes*, and burying three real
 * edits under two hundred "viewed by" lines would make it useless.
 */
export async function getPatientHistory(
  patientId: string | readonly string[],
  db?: Queryable,
  limit = 100,
): Promise<HistoryEntry[]> {
  const database = db ?? (await getDb());
  // A merged record's history is the history of its whole group, so this
  // takes either one id or all of them.
  const ids = typeof patientId === "string" ? [patientId] : [...patientId];

  const { rows } = await database.query<{
    id: string;
    action: string;
    occurred_at: Date;
    actor_name: string | null;
    detail: Record<string, unknown>;
  }>(
    `SELECT a.id::text AS id,
            a.action,
            a.occurred_at,
            u.name AS actor_name,
            a.detail
       FROM audit_event a
       LEFT JOIN staff_user u ON u.id = a.actor_user_id
      WHERE a.action NOT IN ('patient.viewed', 'patient.searched')
        AND (
          (a.entity_type = 'patient' AND a.entity_id = ANY($1::text[]))
          OR a.detail->>'patientId' = ANY($1::text[])
          OR a.detail->>'patientIdA' = ANY($1::text[])
          OR a.detail->>'patientIdB' = ANY($1::text[])
        )
      ORDER BY a.occurred_at DESC, a.id DESC
      LIMIT $2`,
    [ids, limit],
  );

  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    occurredAt: new Date(r.occurred_at),
    actorName: r.actor_name,
    detail: r.detail ?? {},
  }));
}
