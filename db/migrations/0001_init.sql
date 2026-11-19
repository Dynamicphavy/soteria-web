-- ---------------------------------------------------------------------------
-- 0001_init — patient identities, immutable form submissions, follow-up state
--
-- Phase 1 of the staff portal. Deliberately contains NO clinical data: no
-- images, diagnoses, reports or billing. See db/README.md.
--
-- Requires PostgreSQL 13+ (for the built-in gen_random_uuid()).
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Patient identity.
--
-- One row per person we believe we are dealing with. This row is MUTABLE and
-- derived — it is our best current guess, assembled from submissions. The
-- submissions themselves are the record of truth.
--
-- Note the absence of unique constraints on phone/email. Two real people can
-- legitimately share an email address (a family, a workplace), so uniqueness
-- is resolved in application logic, which raises a duplicate_candidate for
-- staff review rather than failing or silently merging.
-- ---------------------------------------------------------------------------
CREATE TABLE patient (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Best-known display name, taken from the most recent submission.
  display_name        text        NOT NULL,
  -- E.164 where we could parse it (+2348033941875); NULL if never supplied.
  phone_normalized    text,
  -- Lower-cased and trimmed; NULL if never supplied.
  email_normalized    text,
  first_seen_at       timestamptz NOT NULL DEFAULT now(),
  last_submission_at  timestamptz NOT NULL DEFAULT now(),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX patient_phone_idx ON patient (phone_normalized)
  WHERE phone_normalized IS NOT NULL;
CREATE INDEX patient_email_idx ON patient (email_normalized)
  WHERE email_normalized IS NOT NULL;
-- Supports the staff name search (ILIKE '%q%'). For a clinic-sized table a
-- scan on this is fine; if the table ever grows past tens of thousands of
-- rows, add the pg_trgm extension and a GIN index instead.
CREATE INDEX patient_name_idx ON patient (lower(display_name));
CREATE INDEX patient_last_submission_idx ON patient (last_submission_at DESC);

-- ---------------------------------------------------------------------------
-- Submissions.
--
-- One row per form a person sent us, holding the identity details EXACTLY as
-- they typed them. Never rewritten, never deleted (see forbid_mutation below)
-- — if someone submits twice with a different spelling of their name, both
-- spellings survive.
--
-- Source-specific fields live in appointment_submission / contact_submission
-- so each form's fields stay typed and distinguishable.
-- ---------------------------------------------------------------------------
CREATE TABLE submission (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id       uuid        NOT NULL REFERENCES patient (id) ON DELETE RESTRICT,
  source           text        NOT NULL CHECK (source IN ('appointment', 'contact')),
  submitted_at     timestamptz NOT NULL DEFAULT now(),
  -- Verbatim, as typed.
  submitted_name   text        NOT NULL,
  submitted_phone  text,
  submitted_email  text
);

CREATE INDEX submission_patient_idx ON submission (patient_id, submitted_at DESC);
CREATE INDEX submission_source_idx ON submission (source, submitted_at DESC);

CREATE TABLE appointment_submission (
  submission_id     uuid PRIMARY KEY REFERENCES submission (id) ON DELETE CASCADE,
  -- Slug from src/lib/site-config.ts (mri, ct, ultrasound, …). Text rather
  -- than an enum so adding a modality does not need a migration.
  service_slug      text    NOT NULL,
  referring_doctor  text,
  preferred_date    date,
  preferred_time    text,
  notes             text,
  consent_given     boolean NOT NULL
);

CREATE TABLE contact_submission (
  submission_id  uuid PRIMARY KEY REFERENCES submission (id) ON DELETE CASCADE,
  subject        text,
  message        text NOT NULL
);

-- Submissions are a record of what someone sent us. Enforce that at the
-- database level, not just in the application, so a stray UPDATE in a console
-- cannot quietly rewrite history.
CREATE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION
    'Table % is append-only: % is not permitted', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER submission_append_only
  BEFORE UPDATE OR DELETE ON submission
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER appointment_submission_append_only
  BEFORE UPDATE OR DELETE ON appointment_submission
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER contact_submission_append_only
  BEFORE UPDATE OR DELETE ON contact_submission
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- ---------------------------------------------------------------------------
-- Follow-up state and staff notes — staff-generated, kept separate from
-- anything the patient submitted.
--
-- *_user_id columns are text and carry no foreign key yet: the staff account
-- tables arrive with authentication in phase 3, and the FKs are added then.
-- ---------------------------------------------------------------------------
CREATE TABLE patient_follow_up (
  patient_id       uuid PRIMARY KEY REFERENCES patient (id) ON DELETE CASCADE,
  status           text        NOT NULL DEFAULT 'new'
                     CHECK (status IN ('new', 'in_progress', 'contacted', 'resolved')),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  updated_by_user_id text
);

CREATE INDEX patient_follow_up_status_idx ON patient_follow_up (status);

CREATE TABLE patient_note (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      uuid        NOT NULL REFERENCES patient (id) ON DELETE CASCADE,
  author_user_id  text,
  body            text        NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  -- Soft delete: a withdrawn note stays auditable.
  deleted_at      timestamptz
);

CREATE INDEX patient_note_patient_idx ON patient_note (patient_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Audit trail.
--
-- `detail` must never contain patient names, phone numbers, email addresses
-- or message bodies — only ids and the shape of the change. See
-- src/lib/db/audit.ts, which is the only sanctioned way to write here.
-- ---------------------------------------------------------------------------
CREATE TABLE audit_event (
  id             bigserial PRIMARY KEY,
  occurred_at    timestamptz NOT NULL DEFAULT now(),
  actor_user_id  text,
  action         text        NOT NULL,
  entity_type    text,
  entity_id      text,
  detail         jsonb       NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX audit_event_entity_idx ON audit_event (entity_type, entity_id, occurred_at DESC);
CREATE INDEX audit_event_actor_idx ON audit_event (actor_user_id, occurred_at DESC);

CREATE TRIGGER audit_event_append_only
  BEFORE UPDATE OR DELETE ON audit_event
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- ---------------------------------------------------------------------------
-- Duplicate candidates.
--
-- Raised by the application when a submission matches more than one existing
-- patient, or matches on a weak signal. Nothing is ever merged automatically.
-- ---------------------------------------------------------------------------
CREATE TABLE duplicate_candidate (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id_a        uuid        NOT NULL REFERENCES patient (id) ON DELETE CASCADE,
  patient_id_b        uuid        NOT NULL REFERENCES patient (id) ON DELETE CASCADE,
  match_reason        text        NOT NULL
                        CHECK (match_reason IN ('phone', 'email', 'phone_and_email')),
  status              text        NOT NULL DEFAULT 'open'
                        CHECK (status IN ('open', 'dismissed', 'merged')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  reviewed_at         timestamptz,
  reviewed_by_user_id text,
  -- Order the pair so the same two patients cannot be raised twice.
  CHECK (patient_id_a < patient_id_b)
);

CREATE UNIQUE INDEX duplicate_candidate_pair_idx
  ON duplicate_candidate (patient_id_a, patient_id_b);
CREATE INDEX duplicate_candidate_status_idx ON duplicate_candidate (status, created_at DESC);
