/**
 * Duplicate review: reading the flagged pairs, and acting on them.
 *
 * Three decisions a member of staff can make about a flagged pair:
 *
 *   • dismiss — these are two different people (a household sharing an email
 *     address, a workplace switchboard number). Reversible, because a
 *     dismissed pair is never raised again: see `reopenCandidate`.
 *   • merge — these are one person. Nothing is deleted; the absorbed record
 *     gets `merged_into_id` and drops out of the lookup. See 0005_merges.sql.
 *   • nothing — leave it open.
 *
 * No authorisation here. `src/lib/staff/duplicates.ts` is the layer that
 * knows who is asking, which keeps everything below testable against a real
 * database with no request in flight.
 */

import { getDb, type Database, type Queryable } from "./client";
import { recordAudit } from "./audit";
import { orderPair } from "./identity";
import type { FollowUpStatus, SubmissionSource } from "./search-terms";
import type {
  CandidateStatus,
  MatchReason,
} from "../staff/duplicate-policy";

export type PatientSummary = {
  id: string;
  displayName: string;
  phone: string | null;
  email: string | null;
  firstSeenAt: Date;
  lastSubmissionAt: Date;
  status: FollowUpStatus;
  sources: SubmissionSource[];
  submissionCount: number;
  noteCount: number;
  /** Set when this record has already been absorbed into another. */
  mergedIntoId: string | null;
};

export type DuplicateCandidate = {
  id: string;
  reason: MatchReason;
  status: CandidateStatus;
  createdAt: Date;
  reviewedAt: Date | null;
  reviewedByName: string | null;
  a: PatientSummary;
  b: PatientSummary;
};

/* ------------------------------------------------------------------ */
/* Merge groups                                                        */
/* ------------------------------------------------------------------ */

/**
 * Every patient row whose history belongs to this record: itself, plus
 * anything merged into it.
 *
 * One level deep by invariant (see 0005_merges.sql), so this is one query
 * rather than a recursive CTE.
 */
export async function mergeGroup(
  patientId: string,
  db?: Queryable,
): Promise<string[]> {
  const database = db ?? (await getDb());
  const { rows } = await database.query<{ id: string }>(
    "SELECT id FROM patient WHERE id = $1 OR merged_into_id = $1 ORDER BY id",
    [patientId],
  );
  return rows.map((r) => r.id);
}

/* ------------------------------------------------------------------ */
/* Reading candidates                                                  */
/* ------------------------------------------------------------------ */

/**
 * The per-record summary shown on both sides of a pair.
 *
 * `COALESCE(sp.merged_into_id, sp.id)` is the effective record a submission
 * belongs to, so a survivor's counts already include everything absorbed
 * into it.
 */
const SUMMARY_CTE = `
  summary AS (
    SELECT p.id,
           p.display_name,
           p.phone_normalized,
           p.email_normalized,
           p.first_seen_at,
           p.last_submission_at,
           p.merged_into_id,
           COALESCE(f.status, 'new') AS status,
           COALESCE(agg.submission_count, 0) AS submission_count,
           agg.sources,
           COALESCE(notes.note_count, 0) AS note_count
      FROM patient p
      LEFT JOIN patient_follow_up f ON f.patient_id = p.id
      LEFT JOIN LATERAL (
        SELECT count(*) AS submission_count,
               array_agg(DISTINCT s.source ORDER BY s.source) AS sources
          FROM submission s
          JOIN patient sp ON sp.id = s.patient_id
         WHERE COALESCE(sp.merged_into_id, sp.id) = p.id
      ) agg ON true
      LEFT JOIN LATERAL (
        SELECT count(*) AS note_count
          FROM patient_note n
          JOIN patient np ON np.id = n.patient_id
         WHERE COALESCE(np.merged_into_id, np.id) = p.id
           AND n.deleted_at IS NULL
      ) notes ON true
  )`;

const SIDE_COLUMNS = [
  "id",
  "display_name",
  "phone_normalized",
  "email_normalized",
  "first_seen_at",
  "last_submission_at",
  "merged_into_id",
  "status",
  "submission_count",
  "sources",
  "note_count",
];

/** `a.id AS a_id, a.display_name AS a_display_name, …` */
function sideSelect(alias: string): string {
  return SIDE_COLUMNS.map((c) => `${alias}.${c} AS ${alias}_${c}`).join(",\n           ");
}

type CandidateRow = Record<string, unknown> & {
  id: string;
  match_reason: MatchReason;
  status: CandidateStatus;
  created_at: Date;
  reviewed_at: Date | null;
  reviewed_by_name: string | null;
};

function summaryOf(row: CandidateRow, alias: "a" | "b"): PatientSummary {
  const get = <T>(column: string) => row[`${alias}_${column}`] as T;
  return {
    id: get<string>("id"),
    displayName: get<string>("display_name"),
    phone: get<string | null>("phone_normalized"),
    email: get<string | null>("email_normalized"),
    firstSeenAt: new Date(get<Date>("first_seen_at")),
    lastSubmissionAt: new Date(get<Date>("last_submission_at")),
    status: get<FollowUpStatus>("status"),
    sources: get<SubmissionSource[] | null>("sources") ?? [],
    submissionCount: Number(get<string | number>("submission_count")),
    noteCount: Number(get<string | number>("note_count")),
    mergedIntoId: get<string | null>("merged_into_id"),
  };
}

function toCandidate(row: CandidateRow): DuplicateCandidate {
  return {
    id: row.id,
    reason: row.match_reason,
    status: row.status,
    createdAt: new Date(row.created_at),
    reviewedAt: row.reviewed_at ? new Date(row.reviewed_at) : null,
    reviewedByName: row.reviewed_by_name,
    a: summaryOf(row, "a"),
    b: summaryOf(row, "b"),
  };
}

const CANDIDATE_FROM = `
      FROM duplicate_candidate d
      JOIN summary a ON a.id = d.patient_id_a
      JOIN summary b ON b.id = d.patient_id_b
      LEFT JOIN staff_user ru ON ru.id = d.reviewed_by_user_id`;

export type CandidateListPage = {
  candidates: DuplicateCandidate[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  /** How many are still awaiting review, whatever this page is showing. */
  openCount: number;
};

export const CANDIDATE_PAGE_SIZE = 20;

export async function listDuplicateCandidates(
  options: { status?: CandidateStatus; page?: number } = {},
  db?: Queryable,
): Promise<CandidateListPage> {
  const database = db ?? (await getDb());
  const pageSize = CANDIDATE_PAGE_SIZE;

  // Only ever one bound parameter from the caller, and it has already been
  // narrowed to one of four literals by `parseCandidateStatus`.
  const params: unknown[] = [];
  const where = options.status
    ? `WHERE d.status = $${params.push(options.status)}`
    : "WHERE d.status <> 'superseded'";

  // The open count is independent of the filter: it drives the badge, which
  // has to say the same thing on every page of every tab.
  const openCount = await countOpenCandidates(database);

  const { rows: filteredRows } = await database.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM duplicate_candidate d ${where}`,
    params,
  );
  const total = Number(filteredRows[0]?.count ?? 0);

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.trunc(options.page ?? 1)), pageCount);

  const limit = `$${params.push(pageSize)}`;
  const offset = `$${params.push((page - 1) * pageSize)}`;

  const { rows } = await database.query<CandidateRow>(
    `WITH ${SUMMARY_CTE}
     SELECT d.id,
            d.match_reason,
            d.status,
            d.created_at,
            d.reviewed_at,
            ru.name AS reviewed_by_name,
            ${sideSelect("a")},
            ${sideSelect("b")}
       ${CANDIDATE_FROM}
      ${where}
      -- Open pairs first and oldest-first within them: the one that has been
      -- waiting longest is the one to deal with.
      ORDER BY (d.status = 'open') DESC,
               CASE WHEN d.status = 'open' THEN d.created_at END ASC,
               d.reviewed_at DESC NULLS LAST,
               d.id
      LIMIT ${limit} OFFSET ${offset}`,
    params,
  );

  return {
    candidates: rows.map(toCandidate),
    total,
    page,
    pageSize,
    pageCount,
    openCount,
  };
}

export async function getDuplicateCandidate(
  candidateId: string,
  db?: Queryable,
): Promise<DuplicateCandidate | null> {
  const database = db ?? (await getDb());
  const { rows } = await database.query<CandidateRow>(
    `WITH ${SUMMARY_CTE}
     SELECT d.id,
            d.match_reason,
            d.status,
            d.created_at,
            d.reviewed_at,
            ru.name AS reviewed_by_name,
            ${sideSelect("a")},
            ${sideSelect("b")}
       ${CANDIDATE_FROM}
      WHERE d.id = $1`,
    [candidateId],
  );

  return rows[0] ? toCandidate(rows[0]) : null;
}

/** How many pairs are waiting, for the badge in the portal header. */
export async function countOpenCandidates(db?: Queryable): Promise<number> {
  const database = db ?? (await getDb());
  const { rows } = await database.query<{ count: string }>(
    "SELECT count(*)::text AS count FROM duplicate_candidate WHERE status = 'open'",
  );
  return Number(rows[0]?.count ?? 0);
}

/* ------------------------------------------------------------------ */
/* Dismiss and re-open                                                 */
/* ------------------------------------------------------------------ */

export type ReviewOutcome =
  | { ok: true; candidate: DuplicateCandidate }
  | {
      ok: false;
      /**
       * `merged_away` is its own reason rather than a kind of `wrong_state`:
       * the pair is in exactly the state the caller expected, it is one of
       * the two records that is no longer there.
       */
      reason: "unknown" | "wrong_state" | "merged_away";
    };

async function setCandidateStatus(
  tx: Queryable,
  candidateId: string,
  from: CandidateStatus,
  to: CandidateStatus,
  actorUserId: string | null,
): Promise<{ a: string; b: string; reason: MatchReason } | null> {
  const { rows } = await tx.query<{
    patient_id_a: string;
    patient_id_b: string;
    match_reason: MatchReason;
  }>(
    `UPDATE duplicate_candidate
        SET status = $3,
            reviewed_at = now(),
            reviewed_by_user_id = $4
      WHERE id = $1 AND status = $2
      RETURNING patient_id_a, patient_id_b, match_reason`,
    [candidateId, from, to, actorUserId],
  );

  const row = rows[0];
  return row
    ? { a: row.patient_id_a, b: row.patient_id_b, reason: row.match_reason }
    : null;
}

/**
 * Marks a pair as two different people.
 *
 * A dismissed pair is never raised again — `raiseDuplicates` in
 * submissions.ts inserts `ON CONFLICT DO NOTHING`, and the row already
 * exists. So this is a decision with a long tail, which is why it can be
 * reversed.
 */
export async function dismissCandidate(
  candidateId: string,
  actorUserId: string,
  db?: Database,
): Promise<ReviewOutcome> {
  const database = db ?? (await getDb());

  const changed = await database.transaction(async (tx) => {
    const pair = await setCandidateStatus(
      tx,
      candidateId,
      "open",
      "dismissed",
      actorUserId,
    );
    if (!pair) return false;

    await recordAudit(tx, {
      action: "duplicate.dismissed",
      actorUserId,
      entityType: "duplicate_candidate",
      entityId: candidateId,
      // patientIdA/B so this turns up in the change history of both records.
      detail: { patientIdA: pair.a, patientIdB: pair.b, reason: pair.reason },
    });

    return true;
  });

  if (!changed) return await absentOrWrongState(candidateId, database);
  return loaded(candidateId, database);
}

/**
 * Puts a dismissed pair back on the review list.
 *
 * Refused when either record has since been merged into another. An open
 * pair has to name two records a human can compare and then act on, and a
 * record that has been absorbed is neither: the queue would show a name that
 * no longer belongs to a record of its own, the badge would count a pair
 * nobody could clear, and `mergePatients` would refuse it as
 * `already_merged` however many times an administrator tried.
 *
 * `carryForward` closes these pairs at the moment of the merge, so in a
 * database that has only ever been written through this module there is
 * nothing here to catch. This is the backstop for the rows that predate that
 * fix, and for any path that does not go through it.
 */
export async function reopenCandidate(
  candidateId: string,
  actorUserId: string,
  db?: Database,
): Promise<ReviewOutcome> {
  const database = db ?? (await getDb());

  const existing = await getDuplicateCandidate(candidateId, database);
  if (!existing) return { ok: false, reason: "unknown" };
  if (existing.a.mergedIntoId || existing.b.mergedIntoId) {
    return { ok: false, reason: "merged_away" };
  }

  const changed = await database.transaction(async (tx) => {
    const pair = await setCandidateStatus(
      tx,
      candidateId,
      "dismissed",
      "open",
      actorUserId,
    );
    if (!pair) return false;

    await recordAudit(tx, {
      action: "duplicate.reopened",
      actorUserId,
      entityType: "duplicate_candidate",
      entityId: candidateId,
      detail: { patientIdA: pair.a, patientIdB: pair.b, reason: pair.reason },
    });

    return true;
  });

  if (!changed) return await absentOrWrongState(candidateId, database);
  return loaded(candidateId, database);
}

async function loaded(
  candidateId: string,
  db: Queryable,
): Promise<ReviewOutcome> {
  const candidate = await getDuplicateCandidate(candidateId, db);
  return candidate
    ? { ok: true, candidate }
    : { ok: false, reason: "unknown" };
}

/** Distinguishes "no such pair" from "somebody already reviewed it". */
async function absentOrWrongState(
  candidateId: string,
  db: Queryable,
): Promise<ReviewOutcome> {
  const candidate = await getDuplicateCandidate(candidateId, db);
  return { ok: false, reason: candidate ? "wrong_state" : "unknown" };
}

/* ------------------------------------------------------------------ */
/* Merge                                                               */
/* ------------------------------------------------------------------ */

export type MergeOutcome =
  | {
      ok: true;
      survivorId: string;
      absorbedId: string;
      submissionsAbsorbed: number;
      notesAbsorbed: number;
      /** Identity fields the survivor had empty and took from the other record. */
      filled: ("phone" | "email")[];
      /** Other open pairs re-raised against the survivor. */
      carriedForward: number;
    }
  | {
      ok: false;
      reason: "unknown" | "same_record" | "already_merged";
    };

/**
 * Merges `absorbedId` into `survivorId`.
 *
 * Nothing is deleted and no submission is rewritten. What changes:
 *
 *   • the absorbed record points at the survivor and leaves the lookup;
 *   • anything previously merged into the absorbed record is re-pointed at
 *     the survivor, so the group stays one level deep;
 *   • the survivor fills *empty* identity fields from the absorbed record —
 *     it never overwrites one it already had;
 *   • the pair's candidate row becomes `merged`, and any other open pair
 *     involving the absorbed record is re-raised against the survivor and
 *     marked `superseded`.
 */
export async function mergePatients(
  survivorId: string,
  absorbedId: string,
  actorUserId: string,
  db?: Database,
): Promise<MergeOutcome> {
  if (survivorId === absorbedId) return { ok: false, reason: "same_record" };

  const database = db ?? (await getDb());

  return database.transaction<MergeOutcome>(async (tx) => {
    // Both rows locked in id order, so two staff merging the same pair from
    // opposite directions cannot interleave.
    const { rows: locked } = await tx.query<{
      id: string;
      merged_into_id: string | null;
      phone_normalized: string | null;
      email_normalized: string | null;
    }>(
      `SELECT id, merged_into_id, phone_normalized, email_normalized
         FROM patient
        WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
      [[survivorId, absorbedId]],
    );

    if (locked.length !== 2) return { ok: false, reason: "unknown" };
    if (locked.some((r) => r.merged_into_id !== null)) {
      return { ok: false, reason: "already_merged" };
    }

    // Which gaps the merge is about to close, worked out before the UPDATE:
    // afterwards both rows look the same and there is nothing left to see.
    const survivorRow = locked.find((r) => r.id === survivorId)!;
    const absorbedRow = locked.find((r) => r.id === absorbedId)!;
    const filled: ("phone" | "email")[] = [];
    if (!survivorRow.phone_normalized && absorbedRow.phone_normalized) {
      filled.push("phone");
    }
    if (!survivorRow.email_normalized && absorbedRow.email_normalized) {
      filled.push("email");
    }

    const { rows: counts } = await tx.query<{
      submissions: string;
      notes: string;
    }>(
      `SELECT (SELECT count(*) FROM submission s
                JOIN patient sp ON sp.id = s.patient_id
               WHERE COALESCE(sp.merged_into_id, sp.id) = $1)::text AS submissions,
              (SELECT count(*) FROM patient_note n
                JOIN patient np ON np.id = n.patient_id
               WHERE COALESCE(np.merged_into_id, np.id) = $1
                 AND n.deleted_at IS NULL)::text AS notes`,
      [absorbedId],
    );

    // Anything the absorbed record had already absorbed comes along.
    await tx.query(
      `UPDATE patient
          SET merged_into_id = $1, updated_at = now()
        WHERE merged_into_id = $2`,
      [survivorId, absorbedId],
    );

    await tx.query(
      `UPDATE patient
          SET merged_into_id = $1,
              merged_at = now(),
              merged_by_user_id = $3,
              updated_at = now()
        WHERE id = $2`,
      [survivorId, absorbedId, actorUserId],
    );

    // Gap-filling only. A survivor that already has a phone number keeps it;
    // the absorbed record's number is still on its submissions, and the
    // lookup searches those.
    await tx.query(
      `UPDATE patient s
          SET phone_normalized   = COALESCE(s.phone_normalized, a.phone_normalized),
              email_normalized   = COALESCE(s.email_normalized, a.email_normalized),
              first_seen_at      = LEAST(s.first_seen_at, a.first_seen_at),
              last_submission_at = GREATEST(s.last_submission_at, a.last_submission_at),
              updated_at         = now()
         FROM patient a
        WHERE s.id = $1 AND a.id = $2`,
      [survivorId, absorbedId],
    );

    const [pairA, pairB] = orderPair(survivorId, absorbedId);
    const { rows: closed } = await tx.query<{ id: string }>(
      `UPDATE duplicate_candidate
          SET status = 'merged', reviewed_at = now(), reviewed_by_user_id = $3
        WHERE patient_id_a = $1 AND patient_id_b = $2 AND status = 'open'
        RETURNING id`,
      [pairA, pairB, actorUserId],
    );

    const carriedForward = await carryForward(
      tx,
      survivorId,
      absorbedId,
      actorUserId,
    );

    await recordAudit(tx, {
      action: "duplicate.merged",
      actorUserId,
      entityType: "patient",
      entityId: survivorId,
      detail: {
        patientIdA: survivorId,
        patientIdB: absorbedId,
        candidateId: closed[0]?.id ?? null,
        submissionsAbsorbed: Number(counts[0]?.submissions ?? 0),
        notesAbsorbed: Number(counts[0]?.notes ?? 0),
        // Field names, not values.
        filled,
        carriedForward,
      },
    });

    return {
      ok: true,
      survivorId,
      absorbedId,
      submissionsAbsorbed: Number(counts[0]?.submissions ?? 0),
      notesAbsorbed: Number(counts[0]?.notes ?? 0),
      filled,
      carriedForward,
    };
  });
}

/**
 * Closes the absorbed record's other pairs, carrying the open ones forward.
 *
 * Every pair naming the absorbed record becomes unanswerable the moment it
 * stops being a record of its own, so all of them are marked `superseded` —
 * which is also what keeps them off the queue's tabs, and therefore out of
 * reach of a "Put back on the list" button that could only ever lead to a
 * dead end.
 *
 * What differs between the two states is whether the question travels:
 *
 *   • **open** — nobody has answered it yet, and the suspicion is still
 *     worth something, so the equivalent pair is raised against the
 *     survivor. `superseded` rather than `dismissed` for the original,
 *     because nobody decided these were different people.
 *   • **dismissed** — somebody already decided these were two different
 *     people. If the absorbed record is the same person as the survivor,
 *     that decision covers the survivor too, so there is nothing to re-ask
 *     and nothing is raised. Re-raising it would put a question staff have
 *     already answered back in front of them.
 */
async function carryForward(
  tx: Queryable,
  survivorId: string,
  absorbedId: string,
  actorUserId: string,
): Promise<number> {
  const { rows: others } = await tx.query<{
    id: string;
    patient_id_a: string;
    patient_id_b: string;
    match_reason: MatchReason;
    status: CandidateStatus;
  }>(
    `SELECT id, patient_id_a, patient_id_b, match_reason, status
       FROM duplicate_candidate
      WHERE status IN ('open', 'dismissed')
        AND (patient_id_a = $1 OR patient_id_b = $1)`,
    [absorbedId],
  );

  let raised = 0;

  for (const other of others) {
    const otherId =
      other.patient_id_a === absorbedId ? other.patient_id_b : other.patient_id_a;

    // A pair between the two records being merged is already closed above.
    if (otherId === survivorId) continue;

    const [a, b] = orderPair(survivorId, otherId);
    const { rows: inserted } =
      other.status === "open"
        ? await tx.query<{ id: string }>(
            `INSERT INTO duplicate_candidate (patient_id_a, patient_id_b, match_reason)
             VALUES ($1, $2, $3)
             ON CONFLICT (patient_id_a, patient_id_b) DO NOTHING
             RETURNING id`,
            [a, b, other.match_reason],
          )
        : { rows: [] };

    if (inserted[0]) {
      raised += 1;
      await recordAudit(tx, {
        action: "duplicate.raised",
        actorUserId,
        entityType: "duplicate_candidate",
        entityId: inserted[0].id,
        detail: { patientIdA: a, patientIdB: b, reason: other.match_reason },
      });
    }

    await tx.query(
      `UPDATE duplicate_candidate
          SET status = 'superseded', reviewed_at = now(), reviewed_by_user_id = $2
        WHERE id = $1`,
      [other.id, actorUserId],
    );
  }

  return raised;
}

/* ------------------------------------------------------------------ */
/* Undo                                                               */
/* ------------------------------------------------------------------ */

export type UnmergeOutcome =
  | { ok: true; survivorId: string; separatedId: string }
  | { ok: false; reason: "unknown" | "not_merged" };

/**
 * Separates a record that was merged into another.
 *
 * Possible at all because a merge destroys nothing. Two things it cannot put
 * back, both stated on screen before anyone confirms a merge:
 *
 *   • a phone number or email address the survivor took to fill a gap of its
 *     own stays on the survivor — we no longer know which record it came
 *     from, and guessing would be worse than leaving it;
 *   • records that the separated one had itself absorbed earlier stay with
 *     the survivor.
 */
export async function unmergePatient(
  absorbedId: string,
  actorUserId: string,
  db?: Database,
): Promise<UnmergeOutcome> {
  const database = db ?? (await getDb());

  return database.transaction<UnmergeOutcome>(async (tx) => {
    const { rows } = await tx.query<{ merged_into_id: string | null }>(
      "SELECT merged_into_id FROM patient WHERE id = $1 FOR UPDATE",
      [absorbedId],
    );

    if (!rows[0]) return { ok: false, reason: "unknown" };
    const survivorId = rows[0].merged_into_id;
    if (!survivorId) return { ok: false, reason: "not_merged" };

    await tx.query(
      `UPDATE patient
          SET merged_into_id = NULL,
              merged_at = NULL,
              merged_by_user_id = NULL,
              updated_at = now()
        WHERE id = $1`,
      [absorbedId],
    );

    // The pair becomes a live question again.
    const [a, b] = orderPair(survivorId, absorbedId);
    await tx.query(
      `UPDATE duplicate_candidate
          SET status = 'open', reviewed_at = now(), reviewed_by_user_id = $3
        WHERE patient_id_a = $1 AND patient_id_b = $2 AND status = 'merged'`,
      [a, b, actorUserId],
    );

    await recordAudit(tx, {
      action: "patient.unmerged",
      actorUserId,
      entityType: "patient",
      entityId: survivorId,
      detail: { patientIdA: survivorId, patientIdB: absorbedId },
    });

    return { ok: true, survivorId, separatedId: absorbedId };
  });
}
