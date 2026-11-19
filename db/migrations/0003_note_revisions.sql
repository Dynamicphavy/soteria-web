-- ---------------------------------------------------------------------------
-- 0003_note_revisions — keep what a staff note used to say.
--
-- The brief asks for notes that can be edited. Editing in place means the
-- previous wording is gone, and on a record about a person's care that is the
-- wrong default: "patient says she is pregnant" being quietly reworded is
-- exactly the change someone will later need to see.
--
-- So an edit writes the OLD body here first. The audit trail says who and
-- when; this says what it said before. Append-only, like the rest of the
-- record of truth.
-- ---------------------------------------------------------------------------

CREATE TABLE patient_note_revision (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id           uuid        NOT NULL REFERENCES patient_note (id) ON DELETE CASCADE,
  -- The note's text *before* the edit that created this row.
  body              text        NOT NULL,
  -- Who made the edit that superseded this text.
  edited_by_user_id uuid        REFERENCES staff_user (id) ON DELETE SET NULL,
  recorded_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX patient_note_revision_note_idx
  ON patient_note_revision (note_id, recorded_at DESC);

CREATE TRIGGER patient_note_revision_append_only
  BEFORE UPDATE OR DELETE ON patient_note_revision
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
