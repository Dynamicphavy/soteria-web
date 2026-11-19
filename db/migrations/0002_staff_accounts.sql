-- ---------------------------------------------------------------------------
-- 0002_staff_accounts — staff sign-in, sessions, and the foreign keys that
-- phase 1 deferred.
--
-- No public sign-up exists and none should. Accounts are created by an
-- administrator, or by scripts/staff-create.ts for the very first one.
-- ---------------------------------------------------------------------------

CREATE TABLE staff_user (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Stored lower-cased; the unique index is what stops two accounts for one
  -- person, so normalisation happens before every write.
  email                text        NOT NULL,
  name                 text        NOT NULL,
  role                 text        NOT NULL DEFAULT 'staff'
                         CHECK (role IN ('administrator', 'staff')),
  -- scrypt, with its parameters stored alongside the hash so the cost can be
  -- raised later without invalidating existing passwords. Never a plaintext
  -- or reversible value. See src/lib/auth/passwords.ts.
  password_hash        text        NOT NULL,
  -- Set when an administrator issues a password; cleared once the staff
  -- member chooses their own.
  must_change_password boolean     NOT NULL DEFAULT false,
  -- Accounts are disabled, never deleted: their notes and audit trail have to
  -- remain attributable.
  disabled_at          timestamptz,
  last_signed_in_at    timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX staff_user_email_idx ON staff_user (lower(email));

-- ---------------------------------------------------------------------------
-- Sessions.
--
-- The cookie holds a random token; this table holds only its SHA-256 hash, so
-- a leaked copy of the database does not hand over live sessions.
--
-- Deliberately no IP address and no user-agent string. They would add another
-- pile of personal data to protect, and the audit trail already records who
-- did what.
-- ---------------------------------------------------------------------------
CREATE TABLE staff_session (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid        NOT NULL REFERENCES staff_user (id) ON DELETE CASCADE,
  token_hash   text        NOT NULL UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  -- Moved forward as the session is used, for the idle timeout.
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  -- The absolute cap. A session dies at this point however active it is.
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz
);

CREATE INDEX staff_session_user_idx ON staff_session (user_id, created_at DESC);
CREATE INDEX staff_session_expiry_idx ON staff_session (expires_at);

-- ---------------------------------------------------------------------------
-- Sign-in attempts, for throttling.
--
-- Keyed on the email that was tried, which may not belong to an account —
-- that is the point. Rows are pruned by src/lib/auth/store.ts; nothing here
-- needs to be kept for long.
-- ---------------------------------------------------------------------------
CREATE TABLE staff_sign_in_attempt (
  id           bigserial PRIMARY KEY,
  email        text        NOT NULL,
  succeeded    boolean     NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX staff_sign_in_attempt_idx
  ON staff_sign_in_attempt (lower(email), attempted_at DESC);

-- ---------------------------------------------------------------------------
-- The foreign keys phase 1 left out, now that there is something to point at.
--
-- All of them are ON DELETE SET NULL: a note, a status change or an audit
-- entry must survive the account that made it. Accounts are disabled rather
-- than deleted in any case, but the constraint should not be the only thing
-- standing between us and an unexplained gap in the audit trail.
-- ---------------------------------------------------------------------------

ALTER TABLE audit_event
  ALTER COLUMN actor_user_id TYPE uuid USING actor_user_id::uuid,
  ADD CONSTRAINT audit_event_actor_fk
    FOREIGN KEY (actor_user_id) REFERENCES staff_user (id) ON DELETE SET NULL;

ALTER TABLE patient_note
  ALTER COLUMN author_user_id TYPE uuid USING author_user_id::uuid,
  ADD CONSTRAINT patient_note_author_fk
    FOREIGN KEY (author_user_id) REFERENCES staff_user (id) ON DELETE SET NULL;

ALTER TABLE patient_follow_up
  ALTER COLUMN updated_by_user_id TYPE uuid USING updated_by_user_id::uuid,
  ADD CONSTRAINT patient_follow_up_updated_by_fk
    FOREIGN KEY (updated_by_user_id) REFERENCES staff_user (id) ON DELETE SET NULL;

ALTER TABLE duplicate_candidate
  ALTER COLUMN reviewed_by_user_id TYPE uuid USING reviewed_by_user_id::uuid,
  ADD CONSTRAINT duplicate_candidate_reviewed_by_fk
    FOREIGN KEY (reviewed_by_user_id) REFERENCES staff_user (id) ON DELETE SET NULL;
