import { config } from "dotenv";
import { getDb, isDatabaseConfigured } from "@/lib/db";
import { countMigrations, findSchemaDrift, hasDrift, markBaselineApplied, migrationState, readBaseline } from "@/lib/db/migrations";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

/**
 * One-time step for a database that was set up with `drizzle-kit push`: checks that it
 * already matches migrations/0000_baseline (tables, columns, defaults, indexes, constraints), then records that
 * migration as applied. Safe to run twice, and does nothing on an empty database or one that
 * already records migrations. Pass --dry-run to only check.
 */
async function main() {
  if (!isDatabaseConfigured()) {
    console.error("DATABASE_URL is not configured. Set it in .env.local or your environment.");
    process.exitCode = 1;
    return;
  }
  const dryRun = process.argv.includes("--dry-run");
  const db = getDb();
  const state = await migrationState(db);
  if (state === "empty") return console.log("Empty database: nothing to baseline. `pnpm db:migrate` creates the schema.");
  if (state === "migrated") return console.log("Migrations are already recorded; nothing to baseline.");
  if (state === "foreign-ledger") {
    console.error("drizzle.__drizzle_migrations has rows that do not start with this repo's 0000_baseline. Check DATABASE_URL.");
    process.exitCode = 1;
    return;
  }
  if (countMigrations() > 1) {
    console.error(
      "migrations/ has more than 0000_baseline, and this step only records 0000. Baseline from a\n" +
        "checkout whose journal holds only 0000_baseline, then run `pnpm db:migrate` on main.",
    );
    process.exitCode = 1;
    return;
  }
  const drift = await findSchemaDrift(db);

  if (hasDrift(drift)) {
    console.error("The database does not match the baseline, so it was not marked:");
    for (const table of drift.missingTables) console.error(`  missing table   ${table}`);
    for (const column of drift.missingColumns) console.error(`  missing column  ${column}`);
    for (const mismatch of drift.typeMismatches) console.error(`  type mismatch   ${mismatch}`);
    for (const mismatch of drift.nullabilityMismatches) console.error(`  null mismatch   ${mismatch}`);
    for (const column of drift.blockingExtraColumns) console.error(`  extra column    ${column}`);
    for (const mismatch of drift.defaultMismatches) console.error(`  default differs ${mismatch}`);
    for (const index of drift.missingIndexes) console.error(`  missing index   ${index}`);
    for (const constraint of drift.missingConstraints) console.error(`  missing constr. ${constraint}`);
    console.error("Reconcile it first (see \"Bringing an older database up to date\" in docs/database.md), then run this again.");
    process.exitCode = 1;
    return;
  }

  const { tag } = readBaseline();
  console.log(`Schema matches ${tag}.`);
  if (dryRun) return console.log("Dry run: nothing written.");
  if (await markBaselineApplied(db)) console.log(`Recorded ${tag} as applied.`);
  else console.log("Another run recorded a migration first; nothing written.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
