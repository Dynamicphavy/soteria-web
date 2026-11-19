# The Place Soteria Radiodiagnostics — website

A rebuild of [theplacesoteria.org](http://www.theplacesoteria.org) for
**The Place Soteria Radiodiagnostic Osogbo Ltd**, a private diagnostic imaging
centre in Agunbelewo, Osogbo, Osun State.

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · Lucide icons.
No jQuery, no Bootstrap, no carousel libraries.

---

## ⚠️ Read this first: three things to fix before launch

### 1. The HTTPS certificate is broken — fix this before anything else

`https://www.theplacesoteria.org` currently serves a **self-signed certificate**,
so every modern browser blocks the site with a full-page security warning. The
old site is only reachable over plain `http://`.

For a medical business this is the single most damaging problem on the site —
worse than any design issue, because visitors never get far enough to see the
design. Install a valid certificate (Let's Encrypt is free, and most Nigerian
hosts offer one-click SSL in cPanel) when this site is deployed.

### 2. The opening hours contradict the signboard

| Source | Mon–Fri | Saturday |
|---|---|---|
| Old website | 9:00am – 6:00pm | 9:00am – 4:00pm |
| Physical signboard at the gate | **1:00pm – 6:00pm** | **9:00am – 2:00pm** |

These cannot both be right. `src/lib/site-config.ts` currently uses the
website's hours and flags `hoursUnconfirmed: true`. **Confirm with the client
and correct it in that one file** — the hours appear in the header, footer,
contact page, booking page and the JSON-LD schema, and all of them read from
there.

### 3. Placeholders are visible on purpose

Anything the client has not supplied renders as a highlighted `TODO` chip rather
than an invented value. A diagnostic centre's credibility rests on its
credentials being true, so nothing here was fabricated. See
[What the client still needs to supply](#what-the-client-still-needs-to-supply).

---

## Running it

```bash
npm install
```

```bash
npm run dev
```

Then open <http://localhost:3000>.

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm test` | Run the test suite (234 tests) |
| `npm run db:migrate` | Apply pending database migrations |
| `npm run db:seed` | Fill the database with synthetic records |
| `npm run staff:create` | Create a staff account (see `STAFF_PORTAL.md`) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |

No database to install: with `DATABASE_URL` unset, the app runs against PGlite
(PostgreSQL compiled to WebAssembly) in `.pglite/`. See
[`db/README.md`](db/README.md).

---

## How this is organised

```
db/
  migrations/          ← numbered .sql, forward-only
  README.md            ← data model, matching rules, privacy decisions
src/
  lib/
    site-config.ts     ← ALL name/address/phone/hours/services data
    validation.ts      ← pure form validation (unit tested)
    validation.test.ts
    actions.ts         ← server actions: rate limit, validate, store, notify
    db/
      client.ts        ← node-postgres in production, PGlite locally
      migrate.ts       identity.ts      submissions.ts
      patients.ts      search-terms.ts  audit.ts
      record.ts        merge.ts         ← notes, status, merges
      staff-accounts.ts                 ← staff accounts, roles, erasure
  components/
    ui.tsx             ← Container, Section, Card, ButtonLink, Todo
    site-header.tsx    site-footer.tsx    whatsapp-button.tsx
    schema.tsx         ← JSON-LD: MedicalBusiness, Breadcrumb, FAQ
    home-sections.tsx  ← the nine homepage sections
    booking-form.tsx   contact-form.tsx   form-fields.tsx
    format.ts          ← dates and phone numbers, in clinic time
    auth/
      passwords.ts     password-policy.ts  session-policy.ts
      store.ts         session.ts          guards.ts  actions.ts
    staff/
      lookup.ts        ← the audited search the portal pages call
      record.ts        ← one patient, with authorisation and auditing
      duplicates.ts    ← reviewing and merging look-alike records
      team.ts          ← who has access, and what they can do
      issued-password.ts ← how a new password reaches the screen, once
      record-actions.ts    duplicate-actions.ts    team-actions.ts
      note-policy.ts       duplicate-policy.ts     team-policy.ts
  middleware.ts        ← noindex + no-store on /staff; NOT the access control
  app/
    layout.tsx         ← document shell only
    (public)/          ← the marketing site, with its own header and footer
      page.tsx  about/  services/  services/[slug]/
      patient-info/  for-doctors/  book/  contact/  not-found.tsx
    staff/             ← the portal: sign-in, lookup, records,
                         duplicates, staff accounts
    sitemap.ts  robots.ts
```

### `site-config.ts` is the single source of truth

The old site spelled the address three different ways across four pages
("Ilubu" vs "Ilobu", "Behinde" vs "Behind"). **Never hard-code an address,
phone number, email or opening time in a component.** Import it:

```ts
import { site } from "@/lib/site-config";
```

Change it once there and it updates the header, footer, every page, the
`<meta>` tags and the structured data together.

---

## What was wrong with the old site, and what replaced it

The previous site was an unmodified **Colorlib "Medic" Bootstrap 4 template**
(jQuery, Owl Carousel, Font Awesome 4, accent `#01d28e`).

| Old | New |
|---|---|
| Self-signed TLS cert; browsers block the site | Needs a valid cert at deploy — see above |
| 4-slide hero carousel, 3 slides identical | One hero, no carousel |
| `services.php` unfinished — cards read "Name of Services" | Five complete service pages with prep, duration, radiation status |
| Blog: "Posted by John doe · 24 February 2020" ×3, nav linked to `#` | Removed; replaced with a real Patient Info section |
| 2 fake testimonials among 4 real ones | Only the 4 genuine ones |
| Social icons all `href="#"`, plus a Dribbble icon | Rendered only when a real URL exists in config |
| Both forms posted to `action="#"` — submissions silently lost | Server actions with validation, honeypot, rate limiting |
| Booking offered only "Consultation" / "General Checkup" | The five real modalities |
| Footer printed `document.write(new Date().getFullYear());` as text | Rendered server-side |
| Address inconsistent across pages | One source of truth |
| 3rd-party getbutton.io widget, orange `#FF6550` | Native `wa.me` deep links in brand colours |
| No about page, prep info, referrer page or schema | All added |
| No meta description, OG tags or structured data | Full metadata + JSON-LD |

### Colour

The template's green (`#01d28e`) was never the brand. The client's actual logo
is **deep blue and red**, and the building itself is painted petrol blue. The
palette in `globals.css` is built from those: `--color-brand-*` (petrol blue)
with `--color-accent-*` (the logo red) used sparingly for calls to action.

---

## Forms

Both forms use React 19 server actions (`src/lib/actions.ts`):

1. **Honeypot** — a hidden `company` field; bots fill it, people don't.
2. **Validation** — `src/lib/validation.ts`, pure and unit-tested.
   Nigerian phone formats, Sundays rejected (the centre is closed), past dates
   rejected, consent required.
3. **Rate limit** — 5 submissions per IP per 10 minutes, in-memory.
   *If you deploy to more than one instance or region, replace this with Redis
   or Upstash — in-memory state is per-process.*
4. **Delivery** — see below.

### Where submissions go

**The database is the system of record.** A submission counts as received once
it is stored; if the write fails, the patient is told plainly and pointed at
the phone number rather than thanked for something that was lost. This is the
one thing the old site got most wrong.

Email is only a notification that something arrived, and it carries **no
patient details** — not in the subject line, not in the body, just a link to
the record in the staff portal. Email is forwarded, left open on shared
screens and retained on servers nobody at the clinic controls; the portal has
sign-in, roles and an audit trail. Worth raising with the client, since it
differs from how they work today.

To turn notifications on: copy `.env.example` to `.env.local` and add a
`RESEND_API_KEY` from [resend.com](https://resend.com). Without one, nothing
is emailed and submissions are still saved.

Note that the booking and contact forms require JavaScript, because they use
`useActionState` for inline error messages. Phone and WhatsApp are offered
alongside every form as a no-JS path.

---

## Staff portal

An internal, sign-in-only tool at `/staff` for finding and following up the
people who register through these forms.

Built so far: the database and identity matching (phase 1), staff sign-in with
roles, sessions and an audit trail (phase 2), the patient lookup — search by
name, phone or email, with source and status filters (phase 3) — and the
patient record, with the full submission history, follow-up status and staff
notes (phase 4), duplicate review, where two look-alike records can be
dismissed as different people or merged (phase 5), and staff account
management — add somebody, change what they can do, take access away, issue a
new password, erase a former colleague's details (phase 6).

A merge destroys nothing: the absorbed record keeps its submissions and points
at the survivor, which reads the whole group. An administrator can separate
the two again.

Staff accounts are never deleted either. Removing access is `disabled_at`, so
the notes and audit entries somebody left stay attributable; erasing a former
colleague's identity overwrites their name and email in that same row rather
than deleting it.

Create the first administrator with:

```bash
npm run staff:create -- --email someone@theplacesoteria.org --name "Their Name"
```

The portal is kept out of search engines three ways — `noindex` meta tag,
`X-Robots-Tag` header, and `Disallow: /staff` in robots.txt — and served
`no-store` so patient details are not left in a shared cache. None of that is
the access control: every page and action calls `requireStaff()` or
`requireAdmin()` server-side.

See [`STAFF_PORTAL.md`](STAFF_PORTAL.md) for the phase plan, what the
authentication enforces, one deliberate deviation from the brief, and the
decisions still needed from the centre.

---

## SEO

- Per-page `<title>`, meta description, canonical URL and Open Graph tags
- `sitemap.xml` and `robots.txt` generated from `site-config.ts`
- JSON-LD: `MedicalBusiness` + `MedicalClinic` (address, hours, both phone
  numbers, all five services), `BreadcrumbList`, `MedicalTest` per service,
  and `FAQPage` on the patient-info page

This is what lets Google show hours and a map pin for searches like
*"MRI scan near me in Osogbo"*. The old site had none of it.

**Still to add:** exact latitude and longitude in the `geo` field of
`LocalBusinessSchema` (`src/components/schema.tsx`), and a Google Business
Profile claim.

---

## Accessibility

Semantic landmarks, a skip link, keyboard navigation, 3px focus rings, labelled
fields with `aria-invalid` / `aria-describedby`, `role="status"` on form
results, alt text on every image, and `prefers-reduced-motion` respected.

---

## Images

Four assets were salvaged from the old site, in `public/images/`:

| File | What it is | Used on |
|---|---|---|
| `soteria-logo.png` | Logo, 1024×1024 PNG | Header, footer, favicon |
| `building-front.jpg` | The centre from the front | Hero, about, OG card |
| `building-side.jpg` | The centre from the side | "Why Soteria" |
| `entrance-signboard.jpg` | Gate and signboard | Contact, location |

**Worth commissioning:** there are no interior photographs, no pictures of the
scanners, and none of the staff. For a diagnostic centre these matter — people
want to see the room they will lie down in. A short photo session would lift
this site more than any further code.

---

## What the client still needs to supply

Each of these renders as a visible `TODO` chip until provided:

1. **Report turnaround times** — routine and urgent (appears on the homepage,
   every service page, patient info and the referrer page)
2. **Prices**, or confirmation that quotes are by request only
3. **Radiologist and radiographer names, qualifications and registration
   numbers** — plus photographs
4. **Equipment makes and models** for the MRI, CT and ultrasound
5. **Accreditations** and professional-body memberships
6. **Correct opening hours** — resolving the signboard conflict above
7. **Real social media profile URLs**, or confirmation there are none
8. **Exact latitude/longitude** for the map and schema
9. **HMO / insurance** arrangements accepted
10. **How reports are delivered** — email, hard copy, collection, or portal
11. **Critical-findings policy** for referring doctors

Grep for `TODO` to find every one of them in context.
