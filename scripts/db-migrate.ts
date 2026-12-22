import { neonConfig, Pool } from "@neondatabase/serverless";
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/neon-serverless";
import { WebSocket as UndiciWebSocket } from "undici";
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import { isDatabaseConfigured } from "@/lib/db";
import { appliedMigrations, migrationState, MIGRATIONS_FOLDER } from "@/lib/db/migrations";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

/**
 * Applies every migration in ./migrations that the database has not recorded yet.
 *
 * Uses Neon's WebSocket driver rather than the app's HTTP one: the HTTP driver has no
 * interactive transactions, so its migrator commits each statement on its own. Here
 * Drizzle runs all pending migrations and their journal rows in one transaction, and a
 * failure rolls the whole run back.
 */
async function main() {
  if (!isDatabaseConfigured()) {
    console.error("DATABASE_URL is not configured. Set it in .env.local or your environment.");
    process.exitCode = 1;
    return;
  }
  // Node 20 has no global WebSocket by default; undici (already a dependency) provides one.
  neonConfig.webSocketConstructor ??= (globalThis.WebSocket ?? UndiciWebSocket) as typeof WebSocket;
  const pool = new Pool({ connectionString: process.env.DATABASE_URL!.trim() });
  try {
    const db = drizzle({ client: pool });
    const state = await migrationState(db);
    if (state === "foreign-ledger") {
      console.error(
        "drizzle.__drizzle_migrations has rows that are not this repo's migrations in order\n" +
          "(another project's ledger, or an applied migration whose SQL changed). Is DATABASE_URL\n" +
          "pointing at the right database? Nothing was run.",
      );
      process.exitCode = 1;
      return;
    }
    if (state === "needs-baseline") {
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
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
