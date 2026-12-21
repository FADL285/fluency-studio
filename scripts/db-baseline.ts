import { config } from "dotenv";
import { getDb, isDatabaseConfigured } from "@/lib/db";
import { findSchemaDrift, hasDrift, markBaselineApplied, readBaseline } from "@/lib/db/migrations";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

/**
 * One-time step for a database that was set up with `drizzle-kit push`: checks that it
 * already has every table and column of migrations/0000_baseline, then records that
 * migration as applied. Safe to run twice. Pass --dry-run to only check.
 */
async function main() {
  if (!isDatabaseConfigured()) {
    console.error("DATABASE_URL is not configured. Set it in .env.local or your environment.");
    process.exitCode = 1;
    return;
  }
  const dryRun = process.argv.includes("--dry-run");
  const db = getDb();
  const drift = await findSchemaDrift(db);

  if (hasDrift(drift)) {
    console.error("The database does not match the baseline, so it was not marked:");
    for (const table of drift.missingTables) console.error(`  missing table   ${table}`);
    for (const column of drift.missingColumns) console.error(`  missing column  ${column}`);
    for (const mismatch of drift.typeMismatches) console.error(`  type mismatch   ${mismatch}`);
    console.error("Bring it up to date with main's schema first (see docs on db:push), then run this again.");
    process.exitCode = 1;
    return;
  }

  const { tag } = readBaseline();
  console.log(`Schema matches ${tag}.`);
  if (dryRun) return console.log("Dry run: nothing written.");
  const marked = await markBaselineApplied(db);
  console.log(marked ? `Recorded ${tag} as applied.` : "Migrations were already recorded; nothing changed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
