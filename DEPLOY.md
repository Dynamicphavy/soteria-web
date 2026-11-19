# Deploying

This application is already wired for two services:

| What | Where | State |
|---|---|---|
| Source | `github.com/Dynamicphavy/soteria-web` (private) | `main` in sync |
| Hosting | Cloudflare Workers, via `@opennextjs/cloudflare` | configured, never deployed |
| Database | Neon PostgreSQL, `eu-west-2` | all six migrations applied |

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

### 2. Give the Worker the database URL

`DATABASE_URL` is deliberately **not** in `wrangler.jsonc`, because that file
is committed. It is a Worker secret, and the value is the one in your
`.env.local`:

```bash
npx wrangler secret put DATABASE_URL
```

Paste the connection string when it asks. It is never echoed and never
written to disk.

### 3. Deploy

```bash
npm run cf:deploy
```

That runs `next build`, compiles it into `.open-next/worker.js`, and uploads
it. **Stop `npm run dev` first** — two Next builds in one directory corrupt
`.next`.

To see it locally in the Workers runtime rather than Node, before committing
to a deploy:

```bash
npm run cf:preview
```

### 4. Create the first administrator

The deployed database has no staff accounts at all, and there is no public
sign-up, so the portal is unreachable until one exists. Run this against
Neon, from your machine:

```bash
npm run staff:create -- --email you@theplacesoteria.org --name "Your Name" --role administrator
```

It reads `DATABASE_URL` from `.env.local`, so it writes to Neon, not to the
local PGlite database. It prints a temporary password once; the account
cannot do anything until that password is changed on first sign-in.

---

## What will break first, and why

**`channel_binding=require` in the connection string.** The Neon URL asks for
SCRAM channel binding, which needs TLS internals that `workerd`'s Node
compatibility layer does not fully expose. If the first deploy fails to
connect, drop that one parameter and keep `sslmode=verify-full`; certificate
verification is the part that matters.

**Connection count.** `node-postgres` pools per isolate, and Workers start
many short-lived isolates. The Neon URL already points at the `-pooler`
host, which is the cheap fix. The Cloudflare-native fix is Hyperdrive:

```bash
npx wrangler hyperdrive create soteria-db --connection-string "$DATABASE_URL"
```

Then bind it in `wrangler.jsonc` and read the binding's connection string
instead of the secret. Worth doing when connection exhaustion actually shows
up in the logs, not before.

**Logs.** `observability.enabled` is already on, so `npx wrangler tail` is
the first place to look. Remember what the audit trail is for: it carries
ids and the shape of a change, never a name or a number, so a Worker log is
not allowed to carry them either.

---

## Before real patients are in here

Deploying is the easy half. These are the centre's decisions and none of them
is a code change:

- **Clear the seed data.** The deployed database holds invented people from
  `npm run db:seed`. Real registrations must not arrive alongside them.
- **Retention and correction**, confirmed against NDPA 2023 with the
  centre's own adviser. `STAFF_PORTAL.md` lists what the portal already
  supports and what it does not.
- **Backups**: Neon's point-in-time recovery, with a *tested* restore.
- **A custom domain** on the Worker, so the portal is not on
  `workers.dev`. Cloudflare dashboard → the Worker → Settings → Domains.
- **Who gets an account**, and which of them are administrators.
