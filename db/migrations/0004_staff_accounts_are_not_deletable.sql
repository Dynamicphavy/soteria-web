-- ---------------------------------------------------------------------------
-- 0004 — a staff account that has done something cannot be deleted.
--
-- 0002 gave audit_event.actor_user_id ON DELETE SET NULL, intending that an
-- audit entry should outlive the account that made it. But audit_event is
-- append-only, enforced by a trigger, so Postgres cannot null that column:
-- deleting a staff account failed with "Table audit_event is append-only",
-- which is true but says nothing useful about what went wrong.
--
-- RESTRICT is what was actually meant. An account that has acted stays
-- referenced, and the error now names the real reason.
--
-- The supported way to remove someone's access is `disabled_at`, not DELETE.
-- Their sessions die on the next request, they cannot sign in, and their
-- notes and audit entries stay attributable — which is the point of having an
-- audit trail at all.
--
-- If the centre is ever obliged to erase a former employee's identity, the
-- operation is to overwrite that staff_user row's name and email in place.
-- That keeps every note and audit entry attached to a single, now-anonymous
-- actor. Deleting the row would scatter the attribution instead, which is
-- both less useful and no more private.
--
-- The other three foreign keys keep ON DELETE SET NULL: patient_note,
-- patient_follow_up and duplicate_candidate all permit UPDATE, so for them
-- the original intent works as written.
-- ---------------------------------------------------------------------------

ALTER TABLE audit_event
  DROP CONSTRAINT audit_event_actor_fk;

ALTER TABLE audit_event
  ADD CONSTRAINT audit_event_actor_fk
    FOREIGN KEY (actor_user_id) REFERENCES staff_user (id) ON DELETE RESTRICT;
