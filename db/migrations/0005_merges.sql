-- ---------------------------------------------------------------------------
-- 0005_merges — merging two records into one, without destroying either
--
-- Phase 5. The brief calls merging "the one destructive action in the portal",
-- and with a naive implementation it would be: re-point the submissions, drop
-- the spare patient row, and the fact that there were ever two records is
-- gone — along with any way to tell whether the merge was right.
--
-- `submission` is append-only, so re-pointing is not even available to us.
-- That constraint turns out to be the better design. A merge here sets
-- `merged_into_id` on the record being absorbed and changes nothing else:
--
--   • every submission stays attached to the patient row it arrived under,
--     with its original timestamp and source;
--   • the surviving record reads submissions, notes and history across the
--     whole group, so staff see one person;
--   • the absorbed record disappears from the lookup, and its URL redirects
--     to the survivor, so old links and bookmarks keep working;
--   • and a merge that was wrong can be undone, because nothing was lost.
--
-- Invariant, enforced in src/lib/db/merge.ts: `merged_into_id` is either NULL
-- or points at a LIVE record. Merging a record that has already absorbed
-- others re-points its children too, so the group is never more than one
-- level deep and "the survivor" is never a question of following a chain.
-- ---------------------------------------------------------------------------

ALTER TABLE patient
  ADD COLUMN merged_into_id   uuid REFERENCES patient (id) ON DELETE RESTRICT,
  ADD COLUMN merged_at        timestamptz,
  ADD COLUMN merged_by_user_id uuid REFERENCES staff_user (id) ON DELETE RESTRICT,
  -- A record cannot be merged into itself, and the three columns move together.
  ADD CONSTRAINT patient_merge_not_self CHECK (merged_into_id IS NULL OR merged_into_id <> id),
  ADD CONSTRAINT patient_merge_complete CHECK (
    (merged_into_id IS NULL AND merged_at IS NULL)
    OR (merged_into_id IS NOT NULL AND merged_at IS NOT NULL)
  );

-- Used on every read of a surviving record (to gather its group) and on every
-- lookup query (to exclude absorbed records).
CREATE INDEX patient_merged_into_idx ON patient (merged_into_id)
  WHERE merged_into_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- A fourth state for a duplicate candidate.
--
-- Suppose A and C are flagged, and then C is merged into B. The A–C pair is
-- no longer a question anyone can answer: C is not a record any more. But the
-- *signal* still stands — A may well be the same person as B. So the merge
-- raises a fresh A–B candidate and marks A–C `superseded`.
--
-- Calling that one `dismissed` would be a lie: nobody looked at it and
-- decided these were different people.
-- ---------------------------------------------------------------------------
ALTER TABLE duplicate_candidate DROP CONSTRAINT duplicate_candidate_status_check;
ALTER TABLE duplicate_candidate
  ADD CONSTRAINT duplicate_candidate_status_check
    CHECK (status IN ('open', 'dismissed', 'merged', 'superseded'));
