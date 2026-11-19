/**
 * Migration runner.
 *
 * Plain numbered `.sql` files in `db/migrations/`, applied in filename order
 * and recorded in `schema_migration`. No ORM, no generated code — the schema
 * is the SQL you can read.
 *
 * Migrations are forward-only. There are no `down` scripts on purpose: this
 * database holds patient contact details, and an automated rollback that
 * drops a column is a data-loss incident waiting to happen. To undo
 * something, write a new migration.
 */

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Database } from "./client";

const MIGRATIONS_DIR = path.join(process.cwd(), "db", "migrations");

const BOOTSTRAP = `
  CREATE TABLE IF NOT EXISTS schema_migration (
    version    text        PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  );
`;

export type MigrationResult = {
  applied: string[];
  alreadyApplied: string[];
};

export async function migrate(
  db: Database,
  { dir = MIGRATIONS_DIR, log = true }: { dir?: string; log?: boolean } = {},
): Promise<MigrationResult> {
  await db.exec(BOOTSTRAP);

  const { rows } = await db.query<{ version: string }>(
    "SELECT version FROM schema_migration",
  );
  const done = new Set(rows.map((r) => r.version));

  const files = (await readdir(dir))
    .filter((f) => f.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b, "en"));

  const applied: string[] = [];
  const alreadyApplied: string[] = [];

  for (const file of files) {
    const version = file.replace(/\.sql$/, "");

    if (done.has(version)) {
      alreadyApplied.push(version);
      continue;
    }

    const sql = await readFile(path.join(dir, file), "utf8");

    // Migration files hold many statements, so they go through `exec` (the
    // simple query protocol) rather than a prepared statement. The explicit
    // BEGIN/COMMIT keeps each file atomic: a failure part-way through leaves
    // the schema exactly as it was, and the version is recorded in the same
    // transaction as the changes it describes.
    try {
      await db.exec(
        `BEGIN;\n${sql}\n;\nINSERT INTO schema_migration (version) ` +
          `VALUES ('${version.replace(/'/g, "''")}');\nCOMMIT;`,
      );
    } catch (error) {
      await db.exec("ROLLBACK;").catch(() => {});
      throw new Error(`Migration ${version} failed`, { cause: error });
    }

    applied.push(version);
    if (log) console.log(`[migrate] applied ${version}`);
  }

  if (log && applied.length === 0) {
    console.log(`[migrate] nothing to do — ${alreadyApplied.length} applied`);
  }

  return { applied, alreadyApplied };
}
