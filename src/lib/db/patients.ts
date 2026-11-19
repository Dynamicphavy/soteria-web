/**
 * Read queries behind the staff lookup.
 *
 * Nothing here checks permissions. Authorisation belongs at the boundary —
 * the server action or route handler that calls these — and phase 3 adds it.
 * Until then these functions are reachable only from the migration and seed
 * scripts and from tests, and no portal route exists.
 */

import { getDb, type Queryable } from "./client";
import {
  parseSearchTerms,
  type FollowUpStatus,
  type SubmissionSource,
} from "./search-terms";

export type PatientSearchResult = {
  id: string;
  displayName: string;
  phone: string | null;
  email: string | null;
  sources: SubmissionSource[];
  submissionCount: number;
  lastSubmissionAt: Date;
  status: FollowUpStatus;
  openDuplicates: number;
};

export type SearchOptions = {
  query?: string | null;
  source?: SubmissionSource;
  status?: FollowUpStatus;
  /** 1-based. */
  page?: number;
  pageSize?: number;
};

/**
 * Joins `submission s` to the patient row it effectively belongs to.
 *
 * `COALESCE(sp.merged_into_id, sp.id)` is the surviving record for a
 * submission: itself for a live record, the survivor for one that has been
 * merged away. Every count, filter and search over submissions goes through
 * this, so a merged record's history stays searchable under the record it is
 * now part of — and under nothing else.
 */
const GROUP_JOIN = `JOIN patient sp ON sp.id = s.patient_id
                 WHERE COALESCE(sp.merged_into_id, sp.id) = p.id`;

export const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

export type SearchPage = {
  results: PatientSearchResult[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
};

export async function searchPatients(
  options: SearchOptions = {},
  db?: Queryable,
): Promise<SearchPage> {
  const database = db ?? (await getDb());
  const terms = parseSearchTerms(options.query);

  const pageSize = Math.min(
    Math.max(1, Math.trunc(options.pageSize ?? DEFAULT_PAGE_SIZE)),
    MAX_PAGE_SIZE,
  );

  // Every value below goes in as a bound parameter. None of the SQL is built
  // from user input — only which pre-written clauses are included.
  const params: unknown[] = [];
  // A record that has been merged into another is not a person any more, it
  // is part of one. Its submissions still count, through the effective-id
  // joins below, but it never appears as a result of its own.
  const where: string[] = ["p.merged_into_id IS NULL"];
  const bind = (value: unknown) => `$${params.push(value)}`;

  if (terms.text) {
    const like = bind(terms.likePattern);
    const clauses = [
      `p.display_name ILIKE ${like}`,
      `p.email_normalized ILIKE ${like}`,
      // Staff sometimes search for the name as the patient typed it, which
      // may differ from the patient row's current display name.
      `EXISTS (SELECT 1 FROM submission s ${GROUP_JOIN}
                  AND (s.submitted_name ILIKE ${like}
                       OR s.submitted_email ILIKE ${like}))`,
    ];

    if (terms.phoneFragment) {
      const digits = bind(`%${terms.phoneFragment}%`);
      clauses.push(
        `p.phone_normalized LIKE ${digits}`,
        // Submitted phone numbers keep their original punctuation, so strip
        // it before comparing.
        `EXISTS (SELECT 1 FROM submission s ${GROUP_JOIN}
                    AND regexp_replace(COALESCE(s.submitted_phone, ''), '\\D', '', 'g') LIKE ${digits})`,
      );
    }

    where.push(`(${clauses.join(" OR ")})`);
  }

  if (options.source) {
    where.push(
      `EXISTS (SELECT 1 FROM submission s ${GROUP_JOIN}
                  AND s.source = ${bind(options.source)})`,
    );
  }

  if (options.status) {
    where.push(`COALESCE(f.status, 'new') = ${bind(options.status)}`);
  }

  const whereSql = `WHERE ${where.join("\n    AND ")}`;

  const baseFrom = `
      FROM patient p
      LEFT JOIN patient_follow_up f ON f.patient_id = p.id`;

  const { rows: countRows } = await database.query<{ count: string }>(
    `SELECT count(*)::text AS count ${baseFrom} ${whereSql}`,
    params,
  );
  const total = Number(countRows[0]?.count ?? 0);

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.trunc(options.page ?? 1)), pageCount);

  const limit = bind(pageSize);
  const offset = bind((page - 1) * pageSize);

  const { rows } = await database.query<{
    id: string;
    display_name: string;
    phone_normalized: string | null;
    email_normalized: string | null;
    last_submission_at: Date;
    status: FollowUpStatus;
    sources: SubmissionSource[] | null;
    submission_count: string;
    open_duplicates: string;
  }>(
    `SELECT p.id,
            p.display_name,
            p.phone_normalized,
            p.email_normalized,
            p.last_submission_at,
            COALESCE(f.status, 'new') AS status,
            agg.sources,
            COALESCE(agg.submission_count, 0)::text AS submission_count,
            (SELECT count(*) FROM duplicate_candidate d
              WHERE d.status = 'open'
                AND (d.patient_id_a = p.id OR d.patient_id_b = p.id))::text
              AS open_duplicates
       ${baseFrom}
       LEFT JOIN LATERAL (
         SELECT array_agg(DISTINCT s.source ORDER BY s.source) AS sources,
                count(*) AS submission_count
           FROM submission s ${GROUP_JOIN}
       ) agg ON true
       ${whereSql}
      ORDER BY p.last_submission_at DESC, p.id
      LIMIT ${limit} OFFSET ${offset}`,
    params,
  );

  return {
    results: rows.map((r) => ({
      id: r.id,
      displayName: r.display_name,
      phone: r.phone_normalized,
      email: r.email_normalized,
      sources: r.sources ?? [],
      submissionCount: Number(r.submission_count),
      lastSubmissionAt: new Date(r.last_submission_at),
      status: r.status,
      openDuplicates: Number(r.open_duplicates),
    })),
    total,
    page,
    pageSize,
    pageCount,
  };
}

/* ------------------------------------------------------------------ */
/* One patient's record                                               */
/* ------------------------------------------------------------------ */

export type AppointmentDetail = {
  kind: "appointment";
  serviceSlug: string;
  referringDoctor: string | null;
  preferredDate: string | null;
  preferredTime: string | null;
  notes: string | null;
  consentGiven: boolean;
};

export type ContactDetail = {
  kind: "contact";
  subject: string | null;
  message: string;
};

export type SubmissionRecord = {
  id: string;
  source: SubmissionSource;
  submittedAt: Date;
  /** Exactly as the person typed them, which may differ between submissions. */
  submittedName: string;
  submittedPhone: string | null;
  submittedEmail: string | null;
  detail: AppointmentDetail | ContactDetail | null;
};

export type PatientNote = {
  id: string;
  body: string;
  authorUserId: string | null;
  /** Null if the account has since been deleted. */
  authorName: string | null;
  createdAt: Date;
  updatedAt: Date;
  /** True when the note has been edited since it was written. */
  edited: boolean;
};

/** A record that was merged into this one. Its submissions show here too. */
export type AbsorbedRecord = {
  id: string;
  displayName: string;
  mergedAt: Date;
  mergedByName: string | null;
};

export type PatientRecord = {
  id: string;
  displayName: string;
  phone: string | null;
  email: string | null;
  firstSeenAt: Date;
  lastSubmissionAt: Date;
  status: FollowUpStatus;
  statusUpdatedAt: Date | null;
  statusUpdatedByUserId: string | null;
  /** Resolved for display; null if nobody has changed it, or the account is gone. */
  statusUpdatedByName: string | null;
  /**
   * Set when this record has itself been merged into another. The caller
   * redirects: the id is still a valid way to reach the person, just not
   * this page.
   */
  mergedIntoId: string | null;
  /** Records merged into this one. Empty for all but a handful of records. */
  mergedFrom: AbsorbedRecord[];
  /** This record's id plus every id merged into it. */
  groupIds: string[];
  submissions: SubmissionRecord[];
  notes: PatientNote[];
  duplicateCandidates: {
    id: string;
    otherPatientId: string;
    otherPatientName: string;
    reason: string;
    createdAt: Date;
  }[];
};

export async function getPatientRecord(
  patientId: string,
  db?: Queryable,
): Promise<PatientRecord | null> {
  const database = db ?? (await getDb());

  const { rows: patientRows } = await database.query<{
    id: string;
    display_name: string;
    phone_normalized: string | null;
    email_normalized: string | null;
    first_seen_at: Date;
    last_submission_at: Date;
    status: FollowUpStatus;
    status_updated_at: Date | null;
    status_updated_by: string | null;
    status_updated_by_name: string | null;
    merged_into_id: string | null;
  }>(
    `SELECT p.id,
            p.display_name,
            p.phone_normalized,
            p.email_normalized,
            p.first_seen_at,
            p.last_submission_at,
            COALESCE(f.status, 'new') AS status,
            f.updated_at         AS status_updated_at,
            f.updated_by_user_id AS status_updated_by,
            su.name              AS status_updated_by_name,
            p.merged_into_id
       FROM patient p
       LEFT JOIN patient_follow_up f ON f.patient_id = p.id
       LEFT JOIN staff_user su ON su.id = f.updated_by_user_id
      WHERE p.id = $1`,
    [patientId],
  );

  const patient = patientRows[0];
  if (!patient) return null;

  // Everything merged into this record, with who did it and when. One level
  // deep by invariant — see 0005_merges.sql.
  const { rows: absorbedRows } = await database.query<{
    id: string;
    display_name: string;
    merged_at: Date;
    merged_by_name: string | null;
  }>(
    `SELECT p.id, p.display_name, p.merged_at, mu.name AS merged_by_name
       FROM patient p
       LEFT JOIN staff_user mu ON mu.id = p.merged_by_user_id
      WHERE p.merged_into_id = $1
      ORDER BY p.merged_at`,
    [patientId],
  );

  // Submissions, notes and history are read across the whole group, so a
  // merged record shows as one person rather than hiding half of someone's
  // history behind an id nobody can find any more.
  const groupIds = [patientId, ...absorbedRows.map((r) => r.id)];

  // One query for the submissions and both detail tables. Appointment and
  // contact fields stay in their own columns, so a submission's source and
  // its original fields remain unambiguous.
  const { rows: submissionRows } = await database.query<{
    id: string;
    source: SubmissionSource;
    submitted_at: Date;
    submitted_name: string;
    submitted_phone: string | null;
    submitted_email: string | null;
    service_slug: string | null;
    referring_doctor: string | null;
    preferred_date: string | null;
    preferred_time: string | null;
    appointment_notes: string | null;
    consent_given: boolean | null;
    subject: string | null;
    message: string | null;
  }>(
    `SELECT s.id,
            s.source,
            s.submitted_at,
            s.submitted_name,
            s.submitted_phone,
            s.submitted_email,
            a.service_slug,
            a.referring_doctor,
            a.preferred_date::text AS preferred_date,
            a.preferred_time,
            a.notes AS appointment_notes,
            a.consent_given,
            c.subject,
            c.message
       FROM submission s
       LEFT JOIN appointment_submission a ON a.submission_id = s.id
       LEFT JOIN contact_submission     c ON c.submission_id = s.id
      WHERE s.patient_id = ANY($1::uuid[])
      ORDER BY s.submitted_at DESC, s.id`,
    [groupIds],
  );

  const { rows: noteRows } = await database.query<{
    id: string;
    body: string;
    author_user_id: string | null;
    author_name: string | null;
    created_at: Date;
    updated_at: Date;
    revisions: string;
  }>(
    `SELECT n.id,
            n.body,
            n.author_user_id,
            u.name AS author_name,
            n.created_at,
            n.updated_at,
            (SELECT count(*) FROM patient_note_revision r
              WHERE r.note_id = n.id)::text AS revisions
       FROM patient_note n
       LEFT JOIN staff_user u ON u.id = n.author_user_id
      WHERE n.patient_id = ANY($1::uuid[]) AND n.deleted_at IS NULL
      ORDER BY n.created_at DESC`,
    [groupIds],
  );

  const { rows: duplicateRows } = await database.query<{
    id: string;
    other_id: string;
    other_name: string;
    match_reason: string;
    created_at: Date;
  }>(
    `SELECT d.id,
            other.id           AS other_id,
            other.display_name AS other_name,
            d.match_reason,
            d.created_at
       FROM duplicate_candidate d
       JOIN patient other
         ON other.id = CASE WHEN d.patient_id_a = ANY($1::uuid[])
                            THEN d.patient_id_b ELSE d.patient_id_a END
      WHERE d.status = 'open'
        AND (d.patient_id_a = ANY($1::uuid[]) OR d.patient_id_b = ANY($1::uuid[]))
        AND NOT (other.id = ANY($1::uuid[]))
        AND other.merged_into_id IS NULL
      ORDER BY d.created_at DESC`,
    [groupIds],
  );

  return {
    id: patient.id,
    displayName: patient.display_name,
    phone: patient.phone_normalized,
    email: patient.email_normalized,
    firstSeenAt: new Date(patient.first_seen_at),
    lastSubmissionAt: new Date(patient.last_submission_at),
    status: patient.status,
    statusUpdatedAt: patient.status_updated_at
      ? new Date(patient.status_updated_at)
      : null,
    statusUpdatedByUserId: patient.status_updated_by,
    statusUpdatedByName: patient.status_updated_by_name,
    mergedIntoId: patient.merged_into_id,
    mergedFrom: absorbedRows.map((r) => ({
      id: r.id,
      displayName: r.display_name,
      mergedAt: new Date(r.merged_at),
      mergedByName: r.merged_by_name,
    })),
    groupIds,
    submissions: submissionRows.map((r) => ({
      id: r.id,
      source: r.source,
      submittedAt: new Date(r.submitted_at),
      submittedName: r.submitted_name,
      submittedPhone: r.submitted_phone,
      submittedEmail: r.submitted_email,
      detail:
        r.source === "appointment" && r.service_slug !== null
          ? {
              kind: "appointment",
              serviceSlug: r.service_slug,
              referringDoctor: r.referring_doctor,
              preferredDate: r.preferred_date,
              preferredTime: r.preferred_time,
              notes: r.appointment_notes,
              consentGiven: r.consent_given ?? false,
            }
          : r.source === "contact" && r.message !== null
            ? { kind: "contact", subject: r.subject, message: r.message }
            : null,
    })),
    notes: noteRows.map((r) => ({
      id: r.id,
      body: r.body,
      authorUserId: r.author_user_id,
      authorName: r.author_name,
      createdAt: new Date(r.created_at),
      updatedAt: new Date(r.updated_at),
      edited: Number(r.revisions) > 0,
    })),
    duplicateCandidates: duplicateRows.map((r) => ({
      id: r.id,
      otherPatientId: r.other_id,
      otherPatientName: r.other_name,
      reason: r.match_reason,
      createdAt: new Date(r.created_at),
    })),
  };
}
