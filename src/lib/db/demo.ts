import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pg-proxy";
import * as schema from "./schema";

/**
 * Local Demo Mode database: an in-process Postgres (PGlite + pgvector) that lives as long as
 * the server process. It runs the same migrations as production and is filled with demo data
 * on first use, so every store takes its normal database path in demo mode too.
 *
 * Drizzle talks to it through the pg-proxy driver. That keeps PGlite and the demo data out of
 * every route that never touches the demo database: they load on the first query.
 */

export type DemoDatabase = ReturnType<typeof createProxyDb>;

const MIGRATIONS_FOLDER = path.join(process.cwd(), "migrations");

const globalForDemo = globalThis as typeof globalThis & {
  __fluencyStudioDemoDb?: { db: DemoDatabase; ready: Promise<PGlite> };
};

/** Queries made by the seeder run here, so they wait for the schema but not for the seed. */
const seeding = new AsyncLocalStorage<true>();

async function openDatabase(): Promise<PGlite> {
  const [{ PGlite }, { vector }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("@electric-sql/pglite-pgvector"),
  ]);
  const pg = new PGlite({ extensions: { vector } });
  const journal = JSON.parse(
    readFileSync(path.join(MIGRATIONS_FOLDER, "meta", "_journal.json"), "utf8"),
  ) as { entries: { tag: string }[] };
  for (const { tag } of journal.entries) {
    const sql = readFileSync(path.join(MIGRATIONS_FOLDER, `${tag}.sql`), "utf8");
    await pg.exec(sql.replaceAll("--> statement-breakpoint", ""));
  }
  return pg;
}

function createProxyDb(run: (sql: string, params: unknown[], method: string) => Promise<unknown[]>) {
  const db = drizzle(
    async (sql, params, method) => ({ rows: await run(sql, params, method) }),
    { schema },
  );
  // The app is written for neon-http, whose batch runs queries in one round trip. One
  // in-process connection has no round trips to save, so run them in order.
  return Object.assign(db, {
    async batch<T extends readonly PromiseLike<unknown>[]>(queries: T) {
      const results: unknown[] = [];
      for (const query of queries) results.push(await query);
      return results as { [K in keyof T]: Awaited<T[K]> };
    },
  });
}

function createDemoDatabase() {

  const db = createProxyDb(async (sql, params, method) => {
    const pg = await (seeding.getStore() ? schemaReady : seeded);
    const result = await pg.query(sql, params, {
      rowMode: method === "all" ? "array" : "object",
    });
    return result.rows as unknown[];
  });

  const schemaReady: Promise<PGlite> = openDatabase();
  const seeded: Promise<PGlite> = schemaReady.then(async (pg) => {
    const { seedDemoDatabase } = await import("@/lib/demo/seed");
    await seeding.run(true, () => seedDemoDatabase(db));
    return pg;
  });
  // Surface a failed start once; every query on this database will reject with it too.
  seeded.catch((error) => console.error("[demo-db] could not start the demo database", error));
  return { db, ready: seeded };
}

/** The demo database for this process, created (and seeded) on first use. */
export function getDemoDatabase(): DemoDatabase {
  globalForDemo.__fluencyStudioDemoDb ??= createDemoDatabase();
  return globalForDemo.__fluencyStudioDemoDb.db;
}

