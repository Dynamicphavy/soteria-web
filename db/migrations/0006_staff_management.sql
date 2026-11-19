-- ---------------------------------------------------------------------------
-- 0006_staff_management — what account management needs that the schema did
-- not already have.
--
-- Two things, and both are about what *cannot* happen.
--
-- 1. `anonymised_at`. 0004 settled that removing a former employee's
--    identity means overwriting their name and email in that row, so every
--    note and audit entry stays attached to one now-anonymous actor. But a
--    row whose name reads "Former member of staff" and whose email is a
--    placeholder is indistinguishable from a careless data-entry mistake.
--    This column is how the portal knows to say which it is.
--
-- 2. A trigger that refuses to leave the centre with no administrator.
--
-- There is deliberately no DELETE path and no new foreign key here: an
-- account is disabled, and 0004 explains why.
-- ---------------------------------------------------------------------------

ALTER TABLE staff_user
  ADD COLUMN anonymised_at timestamptz,
  -- Erasing an identity is the end of an account's life, not something done
  -- to a colleague who is still working here.
  ADD CONSTRAINT staff_user_anonymised_is_disabled CHECK (
    anonymised_at IS NULL OR disabled_at IS NOT NULL
  );

-- ---------------------------------------------------------------------------
-- The last active administrator cannot be demoted or disabled.
--
-- Without this, one mis-click locks the centre out of its own portal with no
-- way back in short of running a script on the server.
--
-- `src/lib/db/staff-accounts.ts` checks the same thing first, so that the
-- screen can say something civil instead of showing a database error, and it
-- locks every active administrator row while it does — two administrators
-- demoting each other at the same moment cannot both pass that check. This
-- trigger is the backstop for everything that does not go through that
-- function: a maintenance script, a hand-written UPDATE in psql, a future
-- feature that forgets. It is the kind of rule that should not depend on
-- remembering.
--
-- The WHEN clause matters as much as the body. Every password change and
-- every sign-in updates staff_user, and a trigger that counted
-- administrators on all of them would refuse to let a member of staff change
-- their own password in a centre that happened to have no administrator at
-- all. It fires only on the two changes that can actually remove the last
-- one.
-- ---------------------------------------------------------------------------

CREATE FUNCTION keep_one_administrator() RETURNS trigger AS $$
DECLARE
  remaining integer;
BEGIN
  SELECT count(*) INTO remaining
    FROM staff_user
   WHERE role = 'administrator'
     AND disabled_at IS NULL;

  IF remaining = 0 THEN
    RAISE EXCEPTION 'This is the last active administrator; demoting or disabling it would leave nobody able to grant access.';
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER staff_user_keep_one_administrator
  AFTER UPDATE ON staff_user
  FOR EACH ROW
  WHEN (
    OLD.role = 'administrator'
    AND OLD.disabled_at IS NULL
    AND (NEW.role <> 'administrator' OR NEW.disabled_at IS NOT NULL)
  )
  EXECUTE FUNCTION keep_one_administrator();
