/**
 * Database access.
 *
 * Two drivers, one interface:
 *
 *   • `DATABASE_URL` set   → node-postgres against a real PostgreSQL server.
 *                            This is what production uses.
 *   • `DATABASE_URL` unset → PGlite, PostgreSQL compiled to WebAssembly,
 *                            running in-process against `.pglite/`.
 *
 * PGlite exists so `npm run dev` and `npm test` work with no database server
 * to install and no container to start. It is genuinely PostgreSQL, so the
 * same SQL and the same migrations run on both — but it is single-process and
 * file-backed, so it is a development convenience and nothing more.
 *
 * NEVER point production at PGlite. See db/README.md.
 *
 * This module is server-only. It is deliberately not marked with the
 * `server-only` package, because the migration script and the test suite
 * import it from plain Node, where that package throws. Nothing under
 * `src/lib/db/` may ever be imported from a `"use client"` component.
 */

export type Row = Record<string, unknown>;

export interface Queryable {
  query<T extends Row = Row>(
    sql: string,
    params?: readonly unknown[],
  ): Promise<{ rows: T[] }>;
}

export interface Database extends Queryable {
  /** Multi-statement SQL, for migrations. Not parameterised. */
  exec(sql: string): Promise<void>;
  /** Runs `fn` in a transaction, rolling back if it throws. */
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  /** Which driver this is, for diagnostics and startup warnings. */
  readonly driver: "postgres" | "pglite";
  close(): Promise<void>;
}

/* ------------------------------------------------------------------ */
/* node-postgres                                                       */
/* ------------------------------------------------------------------ */

/**
 * The certificate authority to verify the database's TLS certificate
 * against, when the one presented is not in the bundle Node carries.
 *
 * Supabase signs its pooler certificate with its own root, so a connection
 * there fails with SELF_SIGNED_CERT_IN_CHAIN. The answer is to supply that
 * root, not to stop checking: `DATABASE_SSL=no-verify` makes every
 * connection to the database unauthenticated, and this one carries patient
 * contact details across the public internet.
 *
 * Held as base64 so it survives a single-line `.env` file and
 * `wrangler secret put` unmangled. PEM text is accepted too.
 */
function certificateAuthority(): string | undefined {
  const value = process.env.DATABASE_SSL_CA?.trim();
  if (!value) return undefined;
  return value.startsWith("-----BEGIN")
    ? value
    : Buffer.from(value, "base64").toString("utf8");
}

/**
 * Everything both Postgres adapters need to open a connection.
 *
 * `tls: false` is for Hyperdrive and nothing else. The hop from the Worker to
 * Hyperdrive does not leave Cloudflare's network, and Hyperdrive makes the
 * TLS connection to the database itself — with verification, against the CA
 * uploaded for it. See `hyperdriveConnectionString` below.
 */
function connectionOptions(connectionString: string, tls = true) {
  const ca = certificateAuthority();

  if (!tls) return { connectionString, ssl: false as const };

  return {
    connectionString,
    // Managed Postgres (Neon, Supabase, RDS) terminates TLS with a chain the
    // Node bundle does not always carry. Supply the root and keep checking;
    // opt out explicitly, and visibly, rather than by default.
    ssl:
      process.env.DATABASE_SSL === "no-verify"
        ? { rejectUnauthorized: false }
        : process.env.DATABASE_SSL === "off"
          ? false
          : ca
            ? { ca, rejectUnauthorized: true }
            : ({ rejectUnauthorized: true } as const),
  };
}

async function createPostgres(connectionString: string): Promise<Database> {
  // Imported dynamically so that a PGlite-only development machine never has
  // to resolve it, and vice versa.
  //
  // `pg` is CommonJS. Whether `await import("pg")` exposes `Pool` as a named
  // export or only under `default` depends on who is doing the loading —
  // Node's interop detects it, the bundlers do not always agree. Taking
  // either shape costs one line and removes a class of "is not a
  // constructor" failure that only ever appears in a deployed environment,
  // because development runs on PGlite and never reaches this function.
  const imported = await import("pg");
  const Pool = imported.Pool ?? imported.default?.Pool;

  if (!Pool) {
    throw new Error(
      "Could not load the PostgreSQL driver: `pg` exposed neither Pool nor " +
        "default.Pool. This is a packaging problem, not a configuration one.",
    );
  }

  const pool = new Pool({
    ...connectionOptions(connectionString),
    max: Number(process.env.DATABASE_POOL_MAX ?? 10),
  });

  return {
    driver: "postgres",
    async query<T extends Row = Row>(sql: string, params?: readonly unknown[]) {
      const result = await pool.query(sql, params as unknown[]);
      return { rows: result.rows as T[] };
    },
    async exec(sql: string) {
      await pool.query(sql);
    },
    async transaction<T>(fn: (tx: Queryable) => Promise<T>) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const out = await fn({
          async query<R extends Row = Row>(
            sql: string,
            params?: readonly unknown[],
          ) {
            const result = await client.query(sql, params as unknown[]);
            return { rows: result.rows as R[] };
          },
        });
        await client.query("COMMIT");
        return out;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

/* ------------------------------------------------------------------ */
/* node-postgres, one connection per use                               */
/* ------------------------------------------------------------------ */

/**
 * The same database, for the Cloudflare Workers runtime.
 *
 * A pool cannot be shared between requests there. A socket belongs to the
 * request that opened it and the runtime tears it down when that request
 * ends; a pooled client handed to the *next* request looks alive, accepts a
 * query, and never answers. The symptom is not an error but a hang — "the
 * Workers runtime canceled this request because it detected that your
 * Worker\'s code had hung" — which is how this reached production. The first
 * query in a fresh isolate always works, so signing in succeeded and the
 * page it redirected to died.
 *
 * So: open a connection, use it, close it. One handshake per query is a real
 * cost, paid over the network to Neon, and the answer to it is Hyperdrive
 * pooling on Cloudflare\'s side — not a pool in here that the runtime will
 * not let us keep. See DEPLOY.md.
 */
async function createPostgresPerUse(
  connectionString: string,
  tls = true,
): Promise<Database> {
  const imported = await import("pg");
  const Client = imported.Client ?? imported.default?.Client;

  if (!Client) {
    throw new Error(
      "Could not load the PostgreSQL driver: `pg` exposed neither Client " +
        "nor default.Client. This is a packaging problem, not a " +
        "configuration one.",
    );
  }

  /** Opens a connection, hands it to `fn`, and always closes it again. */
  async function withClient<T>(
    fn: (client: InstanceType<typeof Client>) => Promise<T>,
  ): Promise<T> {
    const client = new Client(connectionOptions(connectionString, tls));
    await client.connect();
    try {
      return await fn(client);
    } finally {
      // A failure to hang up must not mask the real error above it.
      await client.end().catch(() => {});
    }
  }

  return {
    driver: "postgres",
    async query<T extends Row = Row>(sql: string, params?: readonly unknown[]) {
      return withClient(async (client) => {
        const result = await client.query(sql, params as unknown[]);
        return { rows: result.rows as T[] };
      });
    },
    async exec(sql: string) {
      await withClient((client) => client.query(sql));
    },
    async transaction<T>(fn: (tx: Queryable) => Promise<T>) {
      return withClient(async (client) => {
        await client.query("BEGIN");
        try {
          const out = await fn({
            async query<R extends Row = Row>(
              sql: string,
              params?: readonly unknown[],
            ) {
              const result = await client.query(sql, params as unknown[]);
              return { rows: result.rows as R[] };
            },
          });
          await client.query("COMMIT");
          return out;
        } catch (error) {
          await client.query("ROLLBACK").catch(() => {});
          throw error;
        }
      });
    },
    async close() {
      // Nothing is held open to close.
    },
  };
}

/* ------------------------------------------------------------------ */
/* PGlite                                                              */
/* ------------------------------------------------------------------ */

/**
 * The module specifier, held in a variable so that no bundler can follow it.
 *
 * This is not a style choice. PGlite carries a 7.8 MB `postgres.wasm`, and
 * written as a literal the specifier is traced and that file is copied into
 * the Cloudflare Worker — where it can never run, because production always
 * has DATABASE_URL and this function is therefore never called. It was
 * larger than everything else in the bundle put together.
 *
 * A variable specifier stays a runtime import: Node resolves it when the
 * development fallback actually needs it, and the production build has no
 * idea it exists.
 */
const PGLITE = "@electric-sql/pglite";

/**
 * @param dataDir A directory to persist to, or `undefined` for an in-memory
 *                database that vanishes with the process (used by tests).
 */
export async function createPglite(dataDir?: string): Promise<Database> {
  const { PGlite } = (await import(
    /* webpackIgnore: true */ /* turbopackIgnore: true */ PGLITE
  )) as typeof import("@electric-sql/pglite");
  const pg = await PGlite.create(dataDir);

  return {
    driver: "pglite",
    async query<T extends Row = Row>(sql: string, params?: readonly unknown[]) {
      const result = await pg.query<T>(sql, params as unknown[]);
      return { rows: result.rows };
    },
    async exec(sql: string) {
      await pg.exec(sql);
    },
    async transaction<T>(fn: (tx: Queryable) => Promise<T>) {
      // PGlite rolls back automatically if the callback throws.
      return pg.transaction(async (tx) => {
        return fn({
          async query<R extends Row = Row>(
            sql: string,
            params?: readonly unknown[],
          ) {
            const result = await tx.query<R>(sql, params as unknown[]);
            return { rows: result.rows };
          },
        });
      }) as Promise<T>;
    },
    async close() {
      await pg.close();
    },
  };
}

/* ------------------------------------------------------------------ */
/* Resolution                                                          */
/* ------------------------------------------------------------------ */

const DEV_DATA_DIR = ".pglite";

// Cached on globalThis so Next.js hot reloads reuse one pool rather than
// opening a fresh one on every edit. That caching is a development
// convenience, and on Workers it is a bug — see `onWorkers` below.
const cache = globalThis as typeof globalThis & {
  __soteriaDb?: Promise<Database>;
};

/**
 * True inside the Cloudflare Workers runtime.
 *
 * `workerd` sets this user agent, and it is the documented way to recognise
 * it. Checking the runtime rather than `NODE_ENV` is deliberate: this is not
 * a question about production, it is a question about whether a socket may
 * outlive the request that opened it.
 */
function onWorkers(): boolean {
  return (
    typeof navigator !== "undefined" &&
    navigator.userAgent === "Cloudflare-Workers"
  );
}

/**
 * The Hyperdrive connection string, when Hyperdrive is bound.
 *
 * This binding is not a convenience. The Workers runtime terminates TLS
 * itself and verifies the certificate against its own root store: it ignores
 * a `ca` passed to node-postgres, and it ignores `rejectUnauthorized: false`
 * too. Supabase signs its pooler certificate with Supabase's own private
 * root, so every TLS connection from inside the Worker failed with a bare
 * "internal error" — no handshake, no Postgres, nothing to read in the log.
 * Only an unencrypted connection worked, and that is not an option for a
 * database holding patient contact details.
 *
 * Hyperdrive moves the TLS connection to Cloudflare's own network, where a
 * private CA *can* be supplied — uploaded with
 * `wrangler cert upload certificate-authority` and attached to the config
 * with `--ca-certificate-id`, under `--sslmode verify-full`. It also pools
 * connections, which is the real answer to the one-handshake-per-query cost
 * that `createPostgresPerUse` pays. See DEPLOY.md.
 *
 * Absent outside Workers, and absent during the build, when there is no
 * request and therefore no context — hence the catch.
 */
async function hyperdriveConnectionString(): Promise<string | undefined> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const env = getCloudflareContext().env as unknown as {
      HYPERDRIVE?: { connectionString?: string };
    };
    return env?.HYPERDRIVE?.connectionString;
  } catch {
    return undefined;
  }
}

/**
 * The database as the Workers runtime can reach it.
 *
 * Not cached, and not a pool: a socket belongs to the request that opened it,
 * so every request opens its own connections and closes them again.
 */
async function createWorkersDb(url: string | undefined): Promise<Database> {
  const hyperdrive = await hyperdriveConnectionString();
  if (hyperdrive) return createPostgresPerUse(hyperdrive, false);

  if (!url) {
    throw new Error(
      "Neither a HYPERDRIVE binding nor DATABASE_URL is available. The " +
        "staff portal cannot reach a database.",
    );
  }

  // No Hyperdrive: go straight to the database. This works only where the
  // certificate is signed by a publicly trusted CA — see above.
  return createPostgresPerUse(url, true);
}

export function getDb(): Promise<Database> {
  const url = process.env.DATABASE_URL;

  if (onWorkers()) return createWorkersDb(url);

  cache.__soteriaDb ??= (async () => {
    if (url) return createPostgres(url);

    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "DATABASE_URL is not set. The staff portal needs a PostgreSQL " +
          "database in production — PGlite is for local development only.",
      );
    }

    console.warn(
      "[soteria] DATABASE_URL is not set — using the local PGlite database " +
        `in ${DEV_DATA_DIR}/. Development only.`,
    );
    return createPglite(DEV_DATA_DIR);
  })();

  return cache.__soteriaDb;
}
