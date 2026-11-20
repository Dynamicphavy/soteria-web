# Deploying

This application is already wired for three services:

| What | Where | State |
|---|---|---|
| Source | `github.com/Dynamicphavy/soteria-web` (private) | `main` in sync |
| Hosting | Cloudflare Workers, via `@opennextjs/cloudflare` | deployed |
| Database | Supabase PostgreSQL, `eu-west-1` | all six migrations applied |
| Database access | Cloudflare Hyperdrive → Supabase pooler | config `soteria-supabase`, session pooler (port 5432) |

Keep the repository **private**. It carries the schema and the queries for a
database of patients' contact details, and the seed script's invented people
are not a reason to relax that.

---

## The one-time setup

### 1. Sign in to Cloudflare

```bash
npx wrangler login
```

This opens a browser and is yours to complete; nothing else in this file
works until `npx wrangler whoami` names your account.

### 2. Give Hyperdrive the database URL

The Worker does **not** connect to Supabase directly. It cannot — see *Why
Hyperdrive* below. Hyperdrive holds the credentials; the Worker only holds a
binding to it, and the config id in `wrangler.jsonc` is not a secret.

Supabase's certificate is signed by Supabase's own root, so that root has to
be uploaded once and named on the config:

```bash
npx wrangler cert upload certificate-authority --name supabase-root-2021 --ca-cert supabase-ca.pem
```

```bash
npx wrangler hyperdrive create soteria-supabase --host aws-1-eu-west-1.pooler.supabase.com --port 5432 --database postgres --user "$PGUSER" --password "$PGPASSWORD" --sslmode verify-full --ca-certificate-id "$CA_ID" --caching-disabled
```

Two of those flags are not optional here:

- **`--sslmode verify-full`** with the uploaded CA. Anything less and the
  connection carrying patient contact details is unauthenticated.
- **`--caching-disabled`**. Hyperdrive caches query *results* at the edge by
  default. This database holds patient contact details and none of it should
  sit in a cache.

Put the resulting id in `wrangler.jsonc` under `hyperdrive[0].id`.

### 3. Deploy

```bash
npm run cf:deploy
```

That runs `next build`, compiles it into `.open-next/worker.js`, and uploads
it. **Stop `npm run dev` first** — two Next builds in one directory corrupt
`.next`.

The deploy will refuse to start without a *local* stand-in for the Hyperdrive
binding, even though it is deploying and not running anything. It reads that
from the environment, so it lives in `.dev.vars` (gitignored) and is exported
for the command:

```bash
export CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE="$(grep -m1 '^DATABASE_URL=' .dev.vars | cut -d= -f2-)"
```

### 4. Create the first administrator

The deployed database has no staff accounts at all, and there is no public
sign-up, so the portal is unreachable until one exists. Run this against
Supabase, from your machine:

```bash
npm run staff:create -- --email you@theplacesoteria.org --name "Your Name" --role administrator
```

It reads `DATABASE_URL` from `.env.local`, so it writes to Supabase, not to
the local PGlite database. It prints a temporary password once; the account
cannot do anything until that password is changed on first sign-in.

---

## Why Hyperdrive

Not for pooling. Because a direct connection **does not work at all**.

The Workers runtime terminates TLS itself and verifies the certificate
against its own root store. It ignores a `ca` passed to `node-postgres`, and
it ignores `rejectUnauthorized: false` too. Supabase signs its pooler
certificate with `Supabase Root 2021 CA`, a private root, so every attempt
failed identically:

```
ca+verify:   Error: internal error
verify-only: Error: internal error
no-verify:   Error: internal error
ssl-true:    Error: internal error
ssl-false:   OK
```

Only the unencrypted connection worked, and that is not an option. The error
is also deliberately opaque — no handshake detail, nothing in the log but
`internal error; reference = …` — which is what made it expensive to find.
Neon worked before this because Neon's certificate is publicly trusted.

Hyperdrive moves that TLS connection onto Cloudflare's network, where a
private CA *can* be supplied. It pools connections as well, which is the real
answer to the one-handshake-per-query cost in `createPostgresPerUse`.

`DATABASE_SSL_CA` in `wrangler.jsonc` and `.env.local` is still used — by
`npm run db:migrate`, `db:seed` and `staff:create`, which run in Node on your
machine, where a custom CA is honoured.

---

## What will break first, and why

**`npm run cf:preview` cannot reach Supabase.** It runs `workerd` on your
machine, so it hits exactly the TLS wall described above, and its emulated
Hyperdrive binding connects straight out rather than through Cloudflare. Use
`npm run dev` (PGlite) for day-to-day work and the deployed Worker for
anything that must touch the real database.

**A socket belongs to the request that opened it.** Never cache a pool on
`globalThis` in the Workers path: a pooled client handed to the next request
accepts a query and never answers, and the symptom is a hang — Error 1101 —
rather than an error. This is why `getDb()` branches on the runtime.

**Logs.** `observability.enabled` is on, so `npx wrangler tail` is the first
place to look — but it resolves only over IPv6, so on a network without it
the Cloudflare dashboard (Workers → `soteria-web` → Logs) is the way in.
Remember what the audit trail is for: it carries ids and the shape of a
change, never a name or a number, so a Worker log is not allowed to carry
them either.

---

## Before real patients are in here

Deploying is the easy half. These are the centre's decisions and none of them
is a code change:

- **Clear the test data.** The database holds rows from diagnosis and
  testing, including a patient named *Probe Test*. Real registrations must
  not arrive alongside them, and the append-only triggers mean removing them
  is a deliberate act, not a quiet one.
- **Retention and correction**, confirmed against NDPA 2023 with the
  centre's own adviser. `STAFF_PORTAL.md` lists what the portal already
  supports and what it does not.
- **Backups**: Supabase's point-in-time recovery, with a *tested* restore.
- **A custom domain** on the Worker, so the portal is not on
  `workers.dev`. Cloudflare dashboard → the Worker → Settings → Domains.
- **Who gets an account**, and which of them are administrators.
