/**
 * Applies any pending migrations.  `npm run db:migrate`
 *
 * Safe to run repeatedly — already-applied migrations are skipped.
 */

import { getDb } from "../src/lib/db/client";
import { migrate } from "../src/lib/db/migrate";

async function main() {
  const db = await getDb();
  console.log(`[migrate] driver: ${db.driver}`);

  try {
    const { applied, alreadyApplied } = await migrate(db);
    console.log(
      `[migrate] done — ${applied.length} applied, ${alreadyApplied.length} already present`,
    );
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error("[migrate] failed:", error);
  process.exit(1);
});
