/**
 * Audit trail.
 *
 * The one rule: `detail` carries ids and the shape of a change, never patient
 * data. No names, no phone numbers, no email addresses, no message bodies.
 *
 * Audit logs get read by more people than the records themselves do — they
 * end up in exports, in support tickets, in screenshots. If a name is in
 * there, the access controls on the patient record have been quietly
 * bypassed. `assertNoPatientData` enforces that at the call site rather than
 * trusting everyone to remember.
 */

import type { Queryable } from "./client";

export type AuditAction =
  // Public-site events (no actor).
  | "submission.received"
  | "patient.created"
  | "patient.linked"
  | "duplicate.raised"
  // Staff events (phases 3–6).
  | "staff.signed_in"
  | "staff.sign_in_failed"
  | "staff.signed_out"
  | "staff.password_changed"
  | "patient.searched"
  | "patient.viewed"
  | "follow_up.changed"
  | "note.added"
  | "note.edited"
  | "note.deleted"
  | "duplicate.dismissed"
  | "duplicate.reopened"
  | "duplicate.merged"
  | "patient.unmerged"
  | "staff.invited"
  | "staff.role_changed"
  | "staff.disabled"
  | "staff.enabled"
  | "staff.password_issued"
  | "staff.anonymised";

export type AuditEntityType =
  | "patient"
  | "submission"
  | "note"
  | "duplicate_candidate"
  | "user";

export type AuditEvent = {
  action: AuditAction;
  /** Null for events caused by a member of the public, e.g. a form submission. */
  actorUserId?: string | null;
  entityType?: AuditEntityType;
  entityId?: string;
  detail?: Record<string, unknown>;
};

/** Keys that must never appear in `detail`, however tempting. */
const FORBIDDEN_KEYS = [
  "name",
  "displayname",
  "phone",
  "email",
  "message",
  "notes",
  "note",
  "body",
  "subject",
  "address",
  "referringdoctor",
];

/**
 * Throws if an audit detail looks like it contains patient data.
 *
 * Shallow and key-based by design: it is a guard rail against absent-minded
 * `detail: { ...submission }`, not a classifier. Exported so it can be tested.
 */
export function assertNoPatientData(detail: Record<string, unknown>): void {
  for (const key of Object.keys(detail)) {
    const flat = key.toLowerCase().replace(/[^a-z]/g, "");
    if (FORBIDDEN_KEYS.includes(flat)) {
      throw new Error(
        `Audit detail may not contain patient data (offending key: "${key}"). ` +
          "Record an id and the shape of the change instead.",
      );
    }
  }
}

export async function recordAudit(
  db: Queryable,
  event: AuditEvent,
): Promise<void> {
  const detail = event.detail ?? {};
  assertNoPatientData(detail);

  await db.query(
    `INSERT INTO audit_event (actor_user_id, action, entity_type, entity_id, detail)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [
      event.actorUserId ?? null,
      event.action,
      event.entityType ?? null,
      event.entityId ?? null,
      JSON.stringify(detail),
    ],
  );
}
