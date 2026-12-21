import { config } from "dotenv";
import { migrate } from "drizzle-orm/neon-http/migrator";
import { getDb, isDatabaseConfigured } from "@/lib/db";
import { appliedMigrations, MIGRATIONS_FOLDER } from "@/lib/db/migrations";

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
  const before = await appliedMigrations(db);
  if (before.length === 0) {
    console.warn(
      "No migrations recorded. On a database created with `db:push`, run `pnpm db:baseline` first;\n" +
        "on an empty database this creates the full schema.",
    );
  }
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  const after = await appliedMigrations(db);
  console.log(`Applied ${after.length - before.length} migration(s); ${after.length} recorded in total.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
