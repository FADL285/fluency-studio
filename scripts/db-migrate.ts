import { config } from "dotenv";
import { migrate } from "drizzle-orm/neon-http/migrator";
import { getDb, isDatabaseConfigured } from "@/lib/db";
import { appliedMigrations, migrationState, MIGRATIONS_FOLDER } from "@/lib/db/migrations";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

/** Applies every migration in ./migrations that the database has not recorded yet. */
async function main() {
  if (!isDatabaseConfigured()) {
    console.error("DATABASE_URL is not configured. Set it in .env.local or your environment.");
    process.exitCode = 1;
    return;
  }
  const db = getDb();
  if ((await migrationState(db)) === "needs-baseline") {
    console.error(
      "This database has tables but no recorded migrations (it was set up with `db:push`).\n" +
        "Run `pnpm db:baseline` once first, otherwise the baseline would try to create existing tables.",
    );
    process.exitCode = 1;
    return;
  }
  const before = await appliedMigrations(db);
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  const after = await appliedMigrations(db);
  console.log(`Applied ${after.length - before.length} migration(s); ${after.length} recorded in total.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
