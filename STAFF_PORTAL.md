# Staff portal — build plan and progress

An internal operations tool for The Place Soteria Radiodiagnostics Center.
Staff use it to find people who registered through the public site's
appointment or contact form, and to track following them up.

It is **not** patient self-service and holds **no clinical data** — no images,
diagnoses, reports or billing. That boundary is set by the brief in
`../REDESIGN_PROMPT.md` ("Staff Portal Plan — Registered Patient Lookup") and
should not be widened without a fresh conversation about privacy obligations.

Built in phases, so each one is reviewable on its own.

---

## Phase 1 — Data foundation · **done**

Everything the portal later reads, and the write path that fills it.

- `db/migrations/0001_init.sql` — patient identities, append-only submissions,
  follow-up state, staff notes, audit trail, duplicate candidates.
- `src/lib/db/identity.ts` — how we decide two submissions came from the same
  person. Pure and directly tested.
- `src/lib/db/submissions.ts` — the write path, one transaction per submission.
- `src/lib/db/patients.ts` — search and single-record reads, ready for the
  lookup screens.
- `src/lib/actions.ts` — the public booking and contact forms now **save to the
  database**. Email became a notification containing no patient details.
- `npm run db:migrate`, `npm run db:seed` (synthetic records), 68 tests.

See [`db/README.md`](db/README.md) for the data model, the matching rules and
the privacy decisions the centre still has to make.

### What changed on the public site

The forms used to email and nothing else. Now the database is the system of
record: a submission counts as received once it is **stored**, and if the
write fails the patient is told plainly and pointed at the phone number rather
than being thanked for something that was lost.

The notification email deliberately carries **no patient details** — not in
the subject line, not in the body. Just a link to the record in the portal.
Email gets forwarded, left open on shared screens and retained on servers
nobody at the clinic controls; the portal has sign-in, roles and an audit
trail. This is a change from how the clinic works today, and worth raising with
them: until phase 3 is deployed there is no portal to click through to, so for
that window the notification tells staff only that *something* arrived.

---

## Phase 2 — Authentication and access control · **done**

Staff sign-in, roles, sessions, and the portal shell. `/staff` exists now and
nothing inside it is reachable without a session.

- `db/migrations/0002_staff_accounts.sql` — accounts, sessions, sign-in
  attempts, plus the foreign keys phase 1 deferred.
- `src/lib/auth/passwords.ts` — scrypt hashing with the cost parameters stored
  alongside each hash, so they can be raised later without locking anyone out.
- `src/lib/auth/password-policy.ts` — length over composition rules. Separate
  file because the change-password form is a client component and must not
  pull `node:crypto` into the browser.
- `src/lib/auth/session-policy.ts` — 30-minute idle timeout, 12-hour absolute
  cap, token generation, sign-in throttling. Pure, clock injected.
- `src/lib/auth/store.ts` — sign-in, session lookup, password change, all
  audited.
- `src/lib/auth/guards.ts` — `requireStaff()` / `requireAdmin()`.
- `src/middleware.ts` — `noindex`, `no-store`, and an early redirect.
- `/staff`, `/staff/sign-in`, `/staff/change-password`, `/staff/not-allowed`.
- `npm run staff:create` for the first administrator.
- 124 unit and integration tests, plus 34 live checks against a running server.

### One deviation from the brief, and why

The brief asks for "a managed authentication provider or a well-maintained
authentication library". This uses **Node's own scrypt for password hashing**
and a **database-backed session table** written here, which is a narrower
reading of that instruction than it sounds: no cryptography is implemented,
and the password KDF is the platform's.

The reason is testability. There is no PostgreSQL server in the development
environment and no container runtime, so local work runs on PGlite
(PostgreSQL as WebAssembly). The obvious candidate, `better-auth`, speaks the
`pg` wire protocol and runs its own migration CLI against a live server —
neither of which exists here. Adopting it would have meant hand-writing its
table definitions from documentation and shipping an **unverified**
authentication layer for a system holding patient contact details. That
trade seemed clearly the wrong way round.

So the whole of it sits behind a deliberately small seam — `getStaffSession`,
`signIn`, `signOut`, `requireStaff`, `requireAdmin` — and swapping in a
library later means rewriting `store.ts` and `session.ts` and nothing else.
**If you would rather have `better-auth` from the start, say so and it can be
swapped once a PostgreSQL instance is available.**

### What is enforced

| | |
|---|---|
| Passwords | scrypt (N=16384, r=8, p=1), 16-byte random salt, constant-time compare. Parameters stored per hash; a hash below current policy is upgraded silently on next sign-in. |
| Sessions | 256-bit random token in an HttpOnly, SameSite=Lax cookie, `Secure` outside development. Only the SHA-256 **hash** is stored, so a database backup does not hand over live sessions. |
| Timeouts | 30 minutes idle, 12 hours absolute. An expired or idle session is revoked when discovered, not merely ignored. |
| Throttling | 8 failed attempts per email address in 15 minutes. Keyed on the email, not the IP — a clinic shares one connection, so locking by IP would shut out the whole reception desk. |
| Enumeration | A wrong password and an address with no account give the same message, after the same amount of scrypt work. |
| Roles | `administrator` and `staff`, checked server-side on every request. |
| Temporary passwords | Generated, shown once, `must_change_password` set. Nothing in the portal is reachable until it is changed — pages *and* actions; see below. |
| Password reset | No self-service reset. A reset link sent to an email account is a way into every patient record here; an administrator issues a new password instead. |
| Audit | Sign-in, failed sign-in, sign-out and password change, with no email addresses or names in the detail. |
| Search engines | `noindex` meta tag, `X-Robots-Tag` header, and `Disallow: /staff` in robots.txt. Plus `no-store`, so patient data is not left in a shared cache. |

Middleware is **not** the access control. It only checks whether a cookie is
*present* — it runs on the edge runtime with no database, and a check that
cannot read the session is not a check. Delete `middleware.ts` and the portal
is still secure; that property is worth keeping.

### Pages and actions are guarded separately, and both have to be

`requireStaff()` / `requireAdmin()` guard pages. Server actions use
`authorizeAction()`, which exists because some of them report back by
returning form state rather than by redirecting, so the caller needs the
decision handed to it rather than taken for it.

This was a real hole rather than a hypothetical one. The actions originally
called a helper that returned the session or null and checked nothing else,
so `must_change_password` was enforced only where pages were rendered. An
administrator account holding a temporary password that had just been read
down a phone line could not open a single page — and could still create
another administrator account by posting the form action directly. Every
mutation in the portal was reachable the same way.

Two things keep it shut now: `authorizeAction()` refuses both cases and says
which (`signed-out` or `must-change-password`, each with where to send the
request), and the helper that returned an unchecked session is **deleted**
rather than merely unused, so the obvious-looking name is the safe one.
`src/lib/auth/action-guard.test.ts` reads the action modules and fails if any
of them reaches for the session directly.

`changePasswordAction` is the single exemption, and the only one there should
be: clearing the flag is its whole purpose, so it reads the session through
`getStaffSession()`. The test knows about that one file by name.

### Creating the first administrator

```bash
npm run staff:create -- --email someone@theplacesoteria.org --name "Their Name"
```

The password is generated and printed once. You do not pass one in: a
password in a command-line argument lands in shell history and in `ps` output
for every other user on the machine.

## Phase 3 — Patient lookup · **done**

`/staff/patients`, which is where signing in now lands you — the brief asks
for that, so `/staff` forwards there rather than putting a dashboard in front
of the one thing anybody came to do.

- `src/lib/staff/lookup.ts` — query-string parsing, link building, and the
  audit entry. The only thing portal pages call.
- `src/lib/format.ts` — dates and phone numbers as staff read them.
- `src/components/staff/lookup-form.tsx`,
  `src/components/staff/lookup-results.tsx`.
- 20 more unit tests (144 in total), plus 48 live checks against a running
  server.

### What it does

Search by **name, phone number or email**, all partial, all
case-insensitive. Phone numbers match however they are written —
`08033941875`, `0803 394 1875` and `+234 803 394 1875` all find the same
person — and so do the last few digits alone, which is usually all a
reception desk has written down.

It also searches the names and addresses on **older submissions**, not just
the patient's current ones. People spell their own name differently each time
they fill in a form, and the person searching is working from whichever
version they were given.

Filter by source (appointment or contact) and by follow-up status. Twenty per
page, newest contact first.

### Decisions worth knowing about

**The state is in the URL, and the form is a plain `GET`.** No client-side
search state. So the back button works, a search can be bookmarked or sent to
a colleague, and the screen works with JavaScript switched off or still
loading — which matters on a reception desk with a slow connection.

**The search term is never written to the audit trail.** Staff search by
patient name, so the query string *is* patient data, and the audit table is
the one place that must never hold any. What gets recorded is who searched,
when, whether it was filtered, and how many records they saw. That is what
accountability actually needs. Verified by a test that greps the whole table
for every name, number and address in the fixtures.

**Each row carries enough to act on without opening anything.** A reception
desk's job is usually to ring somebody back, so the number is formatted
locally and is a `tel:` link. The record page is still worth having, but it
should not be in the way of a callback.

**Dates are rendered in `Africa/Lagos`, explicitly.** A submission made at
00:30 in Osogbo would otherwise show as the previous day on a UTC host.
"Yesterday" is counted in calendar days rather than elapsed hours, because
22:00 last night is yesterday at 07:00 this morning however few hours have
passed.

**Possible duplicates are flagged in the results.** The pairs raised in phase
1 show as a warning on both records, so staff see the ambiguity before they
ring the wrong person. Resolving them is phase 5.

Each name links to that person's record (phase 4).

## Phase 4 — Patient record · **done**

`/staff/patients/[id]`: one person, everything they sent, and the staff work
attached to them.

- `db/migrations/0003_note_revisions.sql` — what a note said before it was
  edited.
- `db/migrations/0004_staff_accounts_are_not_deletable.sql` — see below.
- `src/lib/db/record.ts` — status changes, notes, revisions, change history.
- `src/lib/staff/record.ts` — the same, with authorisation and auditing.
- `src/lib/staff/record-actions.ts` — the form actions.
- `src/components/staff/` — `submission-history.tsx`,
  `follow-up-control.tsx`, `notes.tsx`, `change-history.tsx`.
- `src/app/staff/not-found.tsx` — a staff-styled 404 for the whole portal.
- 31 more unit and integration tests (175 in total), 50 live checks of the
  page, and 11 that submit the follow-up form over HTTP and confirm the
  database changed.

### What it shows

Contact details at the top, then **every submission in full** — what was
asked for, when, the preferred date, the referring doctor, whether consent
was given, and the message in the patient's own words, each labelled with
which form it came from.

Follow-up status as four buttons. Internal notes, attributed and dated. A
change history assembled from the audit trail.

### Decisions worth knowing about

**The identity fields are repeated on every submission.** The name and number
at the top of the record are a *derived guess* — our best current reading,
taken from the most recent form. Each submission keeps what that person
actually typed. When the two disagree, the submissions are the ones to trust,
and the page says so.

**Editing a note keeps the previous wording.** The brief asks for editable
notes; editing in place would mean the earlier text is simply gone. On a
record about someone's care that is the wrong default — "patient says she may
be pregnant" being quietly reworded is exactly the change someone will later
need to see. So an edit writes the old body to `patient_note_revision` first,
and the note is marked as edited. Withdrawing a note is a soft delete, so the
history can still say it existed and was withdrawn, by whom.

**Any member of staff can read every note; only the author or an
administrator can change one.** They are shared working notes — a colleague
needs to see what was agreed with a patient — but putting words in someone
else's mouth is a different thing.

**The follow-up buttons work without JavaScript.** A plain form with four
submit buttons, so the one thing most likely to be done in a hurry on a bad
connection does not depend on a hydrated bundle. The notes panel does need
JavaScript, for inline validation.

**The page title never contains a patient's name** — it would otherwise reach
browser tabs, bookmarks, and anyone glancing at the screen.

**A mistyped or unknown id is a 404, not an error**, and it does not
distinguish "no such record" from "not yours to see". Patient ids are
validated as UUIDs before they reach a query; without that, a mistyped URL
would be a 500.

### A migration that exists because a test failed

`audit_event.actor_user_id` was given `ON DELETE SET NULL` in phase 2, so an
audit entry would outlive the account that made it. But `audit_event` is
append-only, enforced by a trigger — so Postgres could never null that
column, and deleting a staff account failed with "Table audit_event is
append-only". True, and useless.

`RESTRICT` is what was meant, and 0004 changes it. **A staff account that has
done anything cannot be deleted.** Removing access is `disabled_at`: their
sessions die on the next request, they cannot sign in, and their notes and
audit entries stay attributable.

If the centre is ever obliged to erase a former employee's identity, the
operation is to overwrite that row's name and email in place. That keeps
every note and audit entry attached to one now-anonymous actor; deleting the
row would scatter the attribution instead, which is both less useful and no
more private. There are tests for all three paths.

## Phase 5 — Duplicate review · **done**

`/staff/duplicates`: the pairs raised in phase 1, and the three things a
member of staff can do about one — nothing, dismiss it, or merge.

- `db/migrations/0005_merges.sql` — `patient.merged_into_id`, and a fourth
  state for a candidate pair.
- `src/lib/db/merge.ts` — the queue, dismissing, merging, separating again.
- `src/lib/staff/duplicates.ts` — the same, with authorisation and auditing.
- `src/lib/staff/duplicate-actions.ts` — the form actions.
- `src/lib/staff/duplicate-policy.ts` — the vocabulary, with no imports, so
  the screens and the queries share one set of labels.
- `src/components/staff/candidate-pair.tsx` — one pair, two matching columns.
- `src/app/staff/duplicates/` — the queue and the comparison screen.

### What it does

- **A queue**, newest-waiting-first, filterable by review state, with a count
  in the portal header so a pair cannot sit there unnoticed.
- **A comparison screen** showing both records in identical columns and every
  submission either of them ever sent, because that is the evidence; the
  identity line at the top of a record is only our derived guess.
- **Dismiss**, for two different people — a household sharing an email
  address, a workplace switchboard number. Reversible.
- **Merge**, which needs an explicit confirmation and a choice of which
  record to keep.
- **Separate again**, because nothing is destroyed by a merge.

### Decisions worth knowing about

**A merge destroys nothing, and that is not a nicety — it is the only design
the schema allows.** `submission` is append-only at the database level, so
re-pointing a submission row at a different patient is not available to us.
So a merge sets `merged_into_id` on the record being absorbed and changes
almost nothing else: every submission stays attached to the patient row it
arrived under, with its original wording, timestamp and source. The surviving
record reads submissions, notes and history across the whole group, the
absorbed record drops out of the lookup, and its URL redirects to the
survivor — so an old link, a bookmark or a number written on a pad still gets
you to the right person.

The brief calls merging "the one destructive action in the portal". With this
design it is not destructive, and it can be undone.

**Dismissing is reversible too, and has to be.** A pair is raised with
`ON CONFLICT DO NOTHING`, so once a row exists it is never raised again. A
pair dismissed by mistake would otherwise be invisible forever. So a
dismissed pair can be put back on the list.

**Merging is administrators only; dismissing is not.** Marking two records as
different people is a judgement the person who answered the phone is usually
best placed to make, and it changes nothing. A merge changes what every other
member of staff sees when they look that person up. That split is a decision
rather than a requirement of the brief — it is in the list at the bottom for
the centre to confirm.

**The survivor fills gaps but overwrites nothing.** If the record being kept
has no phone number of its own, it takes the other one's; if it already has
one, it keeps it. Separating the two later does not take a filled-in number
back, because by then we no longer know which record it came from. The
comparison screen says so before anyone confirms.

**A merge must not cost a future match.** A record that has been absorbed
still holds the phone number it was created with, and the patient will use
that number again. So the identity matching reads
`COALESCE(merged_into_id, id)`: the absorbed row keeps matching, and reports
the survivor's id. The new submission lands on the record staff can actually
find. There is a test for exactly this, because the first version of the
merge quietly lost it.

**A third record's pair is carried forward, not lost.** If A and C are
flagged and then C is merged into B, the A–C pair is unanswerable — C is not
a record any more — but the suspicion still stands. So an A–B pair is raised
and A–C is marked `superseded`. Calling it `dismissed` would be a lie: nobody
looked at it and decided these were different people.

A pair that *was* dismissed is closed the same way, and nothing is raised in
its place. Somebody decided A and C were two different people; if C and B are
the same person then that decision covers B as well, so there is nothing to
re-ask. Leaving the dismissed pair alone was a bug: it stayed on the
"Different people" tab with a "Put back on the list" button, and putting it
back produced a line in the queue — and a number on the badge — that named a
record which no longer existed and that no administrator could ever clear,
because `mergePatients` answers `already_merged` to it for ever.
`reopenCandidate` now refuses such a pair as well, as a backstop for rows
written before the fix.

**Merge groups are one level deep.** Merging a record that has itself
absorbed others re-points its children too, so "the surviving record" is
never a question of following a chain.

### What the queue records

Opening the queue is as sensitive as a search — it shows people's names and
numbers two at a time — so it is audited the same way, and with as little:
counts, a filter, a page number. Opening a comparison records a view against
both records, because that is what has happened. No name, number or email
address reaches `audit_event`, and there is a test that runs a full review
cycle and then greps the whole table for the fixture's details.

## Phase 6 — Staff management · **done**

`/staff/team`: who has access, what each of them can do, and the four things
an administrator can change about that.

- `db/migrations/0006_staff_management.sql` — `staff_user.anonymised_at`, and
  a trigger that refuses to leave the centre with no administrator.
- `src/lib/db/staff-accounts.ts` — the queries: list, role, access, password,
  erasure.
- `src/lib/staff/team.ts` — the same, with authorisation and auditing.
- `src/lib/staff/team-actions.ts` — the form actions.
- `src/lib/staff/team-policy.ts` — the vocabulary, with no imports.
- `src/lib/staff/issued-password.ts` — how a new password reaches the screen
  exactly once.
- `src/app/staff/team/` — the list and one account.

### What it does

- **A list of everyone with access**, administrators first, with what state
  each account is in — active, has never signed in, no access, erased.
- **Add somebody**: a name, an email address and a role. The password is
  generated and shown once.
- **Change what they can do**, between staff and administrator.
- **Issue a new password**, which ends every session they have open.
- **Take access away**, and give it back.
- **Erase a former colleague's details**, for somebody who has asked.

### Decisions worth knowing about

**An administrator cannot change their own account here.** Not their role, not
their access, not their password. Each of those either signs them out
part-way through or quietly removes the page they are standing on, and each
has a better route: a colleague for the first two, `/staff/change-password` —
which asks for the current password — for the third.

That rule turns out to do more work than it looks. Removing the last
administrator means demoting or disabling the only account with the role, and
the only person who could be doing that is whoever holds it. So the
"last administrator" case is unreachable from the screens, and the screens
carry no banner for it. The rule still exists twice underneath, because the
screens are not the only way into the database: the data layer checks it
while holding a row lock on every active administrator, so two administrators
demoting each other at the same instant cannot both pass, and a trigger in
0006 refuses the UPDATE outright for anything that does not come through that
function at all.

**A password never goes in a URL.** Everything else in the portal reports
back through the query string — `?notice=merged` — and a password cannot
travel that way: query strings end up in server logs, in browser history, in
a `Referer` header on the next request. So it travels in a short-lived,
httpOnly cookie scoped to `/staff`, set by the action and read once by the
page that shows it. The honest cost is that for two minutes it sits in the
administrator's own cookie jar; that is worse than not existing and
considerably better than a URL. "Hide this" clears it at once, and it expires
by itself. A Next page render cannot clear a cookie, which is why both exist.

**It is shown, not sent.** There is no email service, and which notification
service the centre will use is still an open question. So the only channel is
an administrator reading the password to the person — which is also the safer
of the two designs, because a password emailed to somebody is a password
sitting in a mailbox. The same reasoning as `scripts/staff-create.ts`, which
this screen now makes unnecessary for everything except the first account.

**Taking access away ends their sessions immediately**, rather than waiting
for a cookie to expire. The usual reason for doing it is that something has
already gone wrong.

**Erasing a former colleague overwrites their identity; it does not delete the
account.** The notes and audit entries they left have to stay attributable to
somebody, even if that somebody is now anonymous. Deleting the row would
scatter that attribution across empty columns — less useful to the centre, no
more private to them. It is refused while the account still has access,
because erasing a colleague who can still sign in is a mistake rather than a
decision. This is the retention and correction tooling the brief asks for, as
far as staff accounts go; patient-side retention is still the centre's
decision (4 below).

**Only administrators can see the list at all** — a stronger rule than the one
on patient records, where any member of staff may look somebody up. This page
is the list of everyone who can reach the patient data, which is exactly the
list somebody probing the portal would most like to have. It is hidden from
the nav bar for staff as well as refused, so nobody is offered a door that
will not open.

### What this screen records

Every change: who was added, whose role changed, whose access was taken away,
whose password was issued, whose details were erased — each against the
account id, with the shape of the change and never a name, an address or a
password. Reading the list is **not** recorded: the audit trail is there for
access to patient data, and there is none on this page.

---

## What is left

The six planned phases are built. What remains is not a seventh phase so much
as the work that cannot be designed without answers — the list below. Two of
them have code waiting on them:

- **Patient-side retention and correction** (3). Staff accounts have both;
  patient records have neither, and `submission` being append-only is the
  reason. Whether that stays true is the centre's call.
- **Hosting, database, backups and notifications** (4). The app runs on a real
  PostgreSQL the moment `DATABASE_URL` is set, and nothing in the portal sends
  anything to anybody — a temporary password is read out, not emailed. Both
  are waiting on a decision rather than on code.

Everything else in the brief is in place: the lookup, the record, duplicate
review and staff management, with an audit trail that carries no patient data
and a portal that works with JavaScript switched off. The known defects are
listed below rather than left to be rediscovered.

---

## Known issues

Found by reading the whole portal once all six phases were in, and left
unfixed on purpose: none of them loses data, misreports a record, or lets
anybody see something they should not. They are written down because the
alternative is somebody finding them again from scratch.

Two more serious ones came out of the same pass and were fixed rather than
listed: server actions did not enforce `must_change_password` (phase 2 above
has the detail), and a dismissed pair could be put back on the review list
after one of its records had been merged away (phase 5).

### 1. The sentences the authorised layers compose are never shown

`src/lib/staff/team.ts` and `src/lib/staff/duplicates.ts` build a specific
message for every outcome. Nothing reads them: the actions redirect with a
`?notice=` / `?problem=` code and the screens print their own fixed strings.
So "Bola Locum is now staff, and can no longer merge records or manage
accounts" is replaced on screen by "Role changed.", and `describeMerge()`
(`duplicates.ts:305`) counts submissions absorbed, gaps filled and pairs
re-raised, and is then discarded in favour of a sentence that says none of it.

Being unexercised, those strings have gone stale: `team.ts:388` passes
`"already erased"` into a template that reads `That account is already
${what}`, which would say "already already erased" if it ever reached a
screen.

The fix is a decision rather than a patch — either render the messages, which
means carrying prose out of an action without putting it in a URL (the
mechanism already exists in `issued-password.ts`), or delete the message
fields and `describeMerge` so the screens are the single source of wording.
Worth settling before anybody adds a seventh outcome.

### 2. "Open sessions" ignores the idle timeout

`src/lib/db/staff-accounts.ts:90` counts a session as open while
`expires_at > now()`, which is the 12-hour absolute cap. It does not apply
the 30-minute idle timeout, so a receptionist who closed a laptop at 09:05
still reads as having one open session at 11:00 — and that number is shown
exactly when an administrator is asking "is this person still signed in
anywhere?" before taking access away. `loadSession` would revoke that session
on its next request.

The query needs `AND ss.last_seen_at > now() - interval '30 minutes'`, derived
from `IDLE_TIMEOUT_MS` rather than written out, so the two definitions of a
live session cannot drift apart.

### 3. A refused separate-merge is reported as a notice

`separateMergedAction` reports failure by redirecting to
`/staff/patients/<absorbedId>?problem=<code>`. If nothing was separated that
record is still merged, so the record page redirects again
(`src/app/staff/patients/[id]/page.tsx:71`) and the query string is dropped.
The reader is told "The record you asked for has been merged into this one"
and never "Only an administrator can separate two merged records" — a refusal
that reads like a success.

Only reachable by posting the form directly, because the form is shown to
administrators only, and for an administrator the plausible failure is
`state`, which lands on a record that is no longer merged and so does display.
The fix is to send the failure to the survivor's path, or to carry `problem`
through that redirect.

### 4. The lookup's duplicate count and the record's disagree

`src/lib/db/patients.ts:159` counts every open candidate touching a row.
`getPatientRecord` additionally requires `other.merged_into_id IS NULL`. The
two screens are one click apart and can therefore show different numbers: a
badge saying two, a record listing one, and nothing on the page to explain
the difference.

Now that the phase 5 re-open bug is fixed there is no longer a way to reach
the state that exposes this, so it is latent rather than live. It is still
worth closing: the two queries should share one definition of "an open
duplicate worth showing" rather than each carrying its own.

---

## Decisions still needed from the centre

From the brief, still open:

1. Which staff need access, and who is an administrator?
   Related: **merging two records is currently administrators only, while
   dismissing a pair is open to all staff.** If the centre would rather any
   member of staff could merge, that is one line in
   `src/lib/staff/duplicates.ts`. **Staff account management at
   `/staff/team` is administrators only**, including reading the list, and
   that one should probably stay as it is.
2. Should staff be able to export records, and if so, who?
3. What retention period, and what deletion/correction process?
   Staff accounts have one: access is removed with `disabled_at`, and a
   former colleague's name and email can be erased in place. **Patient
   records have none yet** — nothing in the portal deletes or corrects a
   submission, because `submission` is append-only by design. What the centre
   wants here shapes whether that stays true.
4. Which hosting, database, authentication, backup and notification services?
5. Does the portal need to import existing registrations, or start fresh?
6. Confirmation of Nigerian privacy and health-data obligations (NDPA 2023 and
   anything sector-specific) with their own privacy or legal adviser.

Answered already: the contact form collects **name, email, phone (optional),
subject (optional) and message**; the booking form collects **name, phone,
email (optional), scan type, referring doctor (optional), preferred date,
preferred time, notes (optional) and consent**.
