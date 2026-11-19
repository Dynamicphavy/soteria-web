# Database

This database holds the contact details of people who have asked a diagnostic
centre for a scan. Treat it accordingly.

It holds **no clinical data** — no images, diagnoses, reports or billing — and
that is a deliberate boundary set by the staff portal plan, not an accident of
the current phase.

---

## Running it

```bash
npm run db:migrate
```

```bash
npm run db:seed
```

`db:seed` writes invented people with invented numbers so the lookup screens
can be built and shown without touching a real registration. It refuses to run
when `NODE_ENV=production`, and refuses to run against a database that already
holds patients unless you pass `--force`.

### Two drivers

| `DATABASE_URL` | Driver | Where |
|---|---|---|
| set | [node-postgres](https://node-postgres.com) against a real PostgreSQL server | every deployed environment |
| unset | [PGlite](https://pglite.dev) — PostgreSQL compiled to WebAssembly, in `.pglite/` | local development and tests only |

PGlite is there so `npm run dev` and `npm test` work with no database to
install and no container to start. It is genuinely PostgreSQL, so the same SQL
and the same migrations run on both, and the test suite exercises the real
schema. But it is single-process and file-backed. **The app refuses to start in
production without `DATABASE_URL`**, and you should never remove that check.

PostgreSQL 13 or newer, for the built-in `gen_random_uuid()`.

---

### PGlite is one process at a time

PGlite is an embedded PostgreSQL, not a server: whichever process opens
`.pglite/` owns it. So do not run a script against it while `npm run dev` is
running — the second process either sees stale data or aborts — and do not
kill the dev server mid-write, which can leave the directory in a state
PGlite refuses to open at all.

If that happens, the dev database is disposable. Move `.pglite/` aside and
rebuild it:

```bash
npm run db:migrate && npm run db:seed
```

A real PostgreSQL server has none of this; it is the price of not needing one
in development.

## Migrations

Numbered `.sql` files in `db/migrations/`, applied in filename order and
recorded in `schema_migration`. No ORM and no generated code: the schema is
the SQL you can read.

Each file runs inside its own transaction, so a failure part-way through leaves
the schema as it was.

**Forward-only, by design.** There are no `down` scripts: this database holds
patient contact details, and an automated rollback that drops a column is a
data-loss incident waiting to happen. To undo something, write a new
migration.

---

## The shape of it

```
patient ─────┬─< submission ──┬── appointment_submission
             │                └── contact_submission
             ├─── patient_follow_up   (one row, mutable)
             ├─< patient_note ──< patient_note_revision
             ├─< duplicate_candidate >─ patient
             └─── merged_into_id ──> patient   (self, nullable)

staff_user ──┬─< staff_session
             └─< staff_sign_in_attempt   (keyed on email, not on the account)

audit_event  (standalone, append-only)
```

### `patient` — a derived guess

One row per person we believe we are dealing with: a display name, and a
normalised phone number and email address to search on. This row is **mutable
and derived**. It is our best current reading of who someone is, assembled
from their submissions.

There are deliberately **no unique constraints** on phone or email. Two real
people can legitimately share an email address, so uniqueness is a judgement
call made in application code — which raises a `duplicate_candidate` for a
human rather than failing the submission or silently merging two people.

### `submission` — the record of truth

One row per form someone actually sent, holding the identity fields **exactly
as they typed them**, alongside `source` (`appointment` or `contact`) and
`submitted_at`.

Source-specific fields live in `appointment_submission` and
`contact_submission`, keyed one-to-one on the submission, so an appointment's
fields and a message's fields stay typed and can never be confused for one
another.

These three tables are **append-only, enforced by database triggers**
(`forbid_mutation()`), not merely by convention. A stray `UPDATE` in a console
raises an exception. If someone submits twice with a different spelling of
their name, both spellings survive; the `patient` row moves on, the history
does not.

### `patient_follow_up`, `patient_note` — staff work

Kept separate from anything the patient submitted, so the two can never be
mistaken for each other in a query or an export. Statuses are `new`,
`in_progress`, `contacted`, `resolved`. Notes are soft-deleted
(`deleted_at`) so a withdrawn note stays auditable.

The `*_user_id` columns are `text` and carry **no foreign key yet** — the
staff account tables arrive with authentication in phase 3, and the
constraints are added then.

### `duplicate_candidate` — surfaced, never merged

Raised by the application when a submission resembles more than one existing
person. The pair is stored in a fixed order (`patient_id_a < patient_id_b`)
under a unique index, so the same two people cannot be flagged twice.

**Nothing is ever merged automatically.** `status` moves to `dismissed`,
`merged` or `superseded` only by a staff action.

`superseded` is for a pair that can no longer be answered as it stands,
because one of its two records has been merged into another and is not a
record of its own any more. A and C were flagged, then C was merged into B:
the question is re-raised as A–B and the old row is closed. Calling that one
`dismissed` would claim somebody looked at it and decided these were
different people.

A pair that was already `dismissed` when the merge happened is closed the
same way, with nothing raised in its place — the decision that A and C are
different people carries over to B. An open pair naming an absorbed record is
a line in the review queue that nobody can ever clear, so no path may create
one: `carryForward` closes them at the merge, and `reopenCandidate` refuses
to re-open one.

A pair is inserted `ON CONFLICT DO NOTHING`, so once the row exists it is
never raised again — which is why a dismissed pair can be put back on the
list. A dismissal made in error would otherwise be invisible forever.

### `patient.merged_into_id` — a merge that destroys nothing

`submission` is append-only at the database level, so a merge cannot re-point
a submission row at another patient. That constraint produced the better
design: merging sets `merged_into_id` on the record being absorbed and leaves
everything else where it is.

- Every submission stays attached to the patient row it arrived under, with
  its original wording, timestamp and source.
- The surviving record reads submissions, notes and history across the whole
  group — `COALESCE(sp.merged_into_id, sp.id) = p.id` is the effective-record
  join, and it appears in every count, filter and search over submissions.
- An absorbed record never appears in the lookup as a person of its own
  (`WHERE p.merged_into_id IS NULL`), but its URL redirects to the survivor,
  so old links and bookmarks still work.
- Identity matching deliberately *does* consider absorbed rows, reporting
  `COALESCE(merged_into_id, id)`: someone who booked under the old number
  will use it again, and that submission has to land on the record staff can
  find.
- A merge can be undone, because nothing was lost.

**Invariant:** `merged_into_id` is either NULL or points at a live record.
Merging a record that has itself absorbed others re-points its children too,
so a group is never more than one level deep and "the survivor" is never a
matter of following a chain. Enforced in `src/lib/db/merge.ts`, not by the
schema.

The one thing a merge changes about the survivor is gap-filling: an empty
phone number or email address is taken from the absorbed record, and one that
is already there is never overwritten. Separating the records later does not
take a filled-in value back — by then we no longer know which record it came
from, and guessing would be worse than leaving it. The screen says so before
anyone confirms.

### `staff_user` — disabled, erased, never deleted

An account is removed from use in one of two ways, and neither of them is
`DELETE`:

- **`disabled_at`** takes access away. Their sessions are revoked on the spot,
  they cannot sign in, and every note and audit entry they left stays
  attributable. This is what to do when somebody leaves, or on the day a
  laptop goes missing. It can be undone.
- **`anonymised_at`** erases *who they were*: the name and email on that row
  are overwritten in place, the address becoming a unique one at `.invalid`
  (RFC 2606 reserves it precisely so it can never resolve). The row itself
  stays, so the work done under it remains attached to one person who is now
  anonymous. It cannot be undone, and it is refused on an account that still
  has access.

Erasing rather than deleting is the point, not a compromise. Deleting the row
would scatter that attribution across null columns — less useful to the centre
and no more private to the person, since what is actually identifying is the
name and the address, and those are gone either way.
`0004_staff_accounts_are_not_deletable.sql` makes `DELETE` fail rather than
leaving it as a convention somebody might follow.

**One invariant has a trigger:** `keep_one_administrator()` refuses an UPDATE
that would demote or disable the last administrator with access. One mis-click
would otherwise lock the centre out of its own portal with no way back short
of a script on the server. `src/lib/db/staff-accounts.ts` checks the same
thing first — locking every active administrator row, so two administrators
demoting each other at once cannot both pass — so that the screen can say
something civil; the trigger is the backstop for a maintenance script, a
hand-written UPDATE, or a future feature that forgets.

The trigger's `WHEN` clause is as important as its body. Every sign-in and
every password change updates `staff_user`, and a trigger that counted
administrators on all of them would stop a receptionist changing their own
password in a centre that happened to have no administrator at all. It fires
only on the two changes that can actually remove the last one.

### `audit_event` — append-only, and patient-free

`detail` carries ids and the shape of a change. It must never carry a name, a
phone number, an email address or a message body.

This is not squeamishness. Audit logs are read by more people than the records
themselves: they end up in exports, support tickets and screenshots. A name in
there has quietly bypassed every access control on the patient record.
`assertNoPatientData()` in `src/lib/db/audit.ts` rejects the obvious mistakes
(`detail: { ...submission }`) at the call site, and
`recordAudit()` is the only sanctioned way to write to this table.

---

## How identity matching decides

All of it is in `src/lib/db/identity.ts`, which is pure and tested directly —
this is the one piece of logic that can quietly corrupt the records.

| Signal | Weight |
|---|---|
| Phone number matches | Strongest. People give the clinic their own mobile. |
| Email matches | Reasonable, but families and workplaces share mailboxes. |
| Name matches | **Nothing.** On its own it is not evidence, and merging on it would be a privacy breach. |

The rules, in order:

1. No phone and no usable email → new record. A name alone identifies nobody.
2. Phone matches an existing person → link to them.
3. Email matches, and **both** records have a mobile number but they differ →
   **do not link.** Create a new record and flag the pair for review. Two
   different mobile numbers behind one mailbox is more likely two people.
4. Email matches and the existing record has no phone number → link. Someone
   who sends a message (email required, phone optional) and later books a scan
   (phone required) is the most common journey through this site; splitting
   that person in two every time would bury the genuine duplicates in noise.
5. More than one person matches → link to the strongest and flag the rest.

A phone number we cannot parse as a Nigerian mobile is stored verbatim on the
submission but **not** used for matching, because a wrong normalisation merges
two strangers.

---

## Before this goes near real data

These are the centre's decisions, not the developer's:

- **Retention and deletion.** How long are registrations kept, and what is the
  process when someone asks to be removed or corrected? Nothing in this schema
  expires on its own.
- **Backups.** Managed PostgreSQL backups, plus a documented and *tested*
  restore. Encryption at rest comes from the provider.
- **Nigerian privacy and health-data obligations** (NDPA 2023 and any
  sector-specific rules) confirmed with the centre's own privacy or legal
  adviser.
- **Who gets access**, and who is an administrator.
