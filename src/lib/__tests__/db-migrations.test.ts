// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, describe, expect, it } from "vitest";
import {
  appliedMigrations,
  findSchemaDrift,
  hasDrift,
  markBaselineApplied,
  migrationState,
  MIGRATIONS_FOLDER,
} from "@/lib/db/migrations";
import * as schema from "@/lib/db/schema";

/** Each test gets its own in-process Postgres with pgvector. */
const open: PGlite[] = [];
async function freshDb() {
  const pg = new PGlite({ extensions: { vector } });
  open.push(pg);
  return drizzle({ client: pg, schema });
}

/** A database set up the old way, by pushing the current schema without migrations. */
async function pushedDb() {
  const db = await freshDb();
  await db.execute(sql`create extension if not exists vector`);
  const { generateDrizzleJson, generateMigration } = await import("drizzle-kit/api");
  const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema));
  for (const statement of statements) await db.execute(sql.raw(statement));
  return db;
}

afterEach(async () => {
  await Promise.all(open.splice(0).map((pg) => pg.close()));
});

describe("migrations", () => {
  it("are in sync with schema.ts (run `pnpm db:generate` after a schema change)", async () => {
    const { generateDrizzleJson, generateMigration } = await import("drizzle-kit/api");
    const journal = JSON.parse(
      readFileSync(path.join(MIGRATIONS_FOLDER, "meta/_journal.json"), "utf8"),
    ) as { entries: { idx: number }[] };
    const last = journal.entries.at(-1)!;
    const snapshot = JSON.parse(
      readFileSync(
        path.join(MIGRATIONS_FOLDER, "meta", `${String(last.idx).padStart(4, "0")}_snapshot.json`),
        "utf8",
      ),
    );

    const pending = await generateMigration(snapshot, generateDrizzleJson(schema));

    expect(pending).toEqual([]);
  }, 60_000);

  it("create the full schema on an empty database", async () => {
    const db = await freshDb();
    expect(await migrationState(db)).toBe("empty");

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    expect(await migrationState(db)).toBe("migrated");
    expect(hasDrift(await findSchemaDrift(db))).toBe(false);
    expect(await appliedMigrations(db)).toHaveLength(1);
  }, 60_000);

  it("baseline a pushed database so migrate has nothing to redo", async () => {
    const db = await pushedDb();
    await db.execute(sql`insert into users (id, name, email, email_verified, created_at, updated_at)
      values ('u1', 'Fadl', 'learner@example.test', true, now(), now())`);

    expect(await migrationState(db)).toBe("needs-baseline");
    expect(hasDrift(await findSchemaDrift(db))).toBe(false);
    expect(await markBaselineApplied(db)).toBe(true);
    expect(await migrationState(db)).toBe("migrated");
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    expect(await appliedMigrations(db)).toHaveLength(1);
    expect(await markBaselineApplied(db)).toBe(false);
    const users = await db.execute(sql`select count(*)::int as n from users`);
    expect(users.rows[0]).toEqual({ n: 1 });
  }, 60_000);

  it("report what a stale database is missing instead of marking it", async () => {
    const db = await pushedDb();
    await db.execute(sql`drop table review_settings`);
    await db.execute(sql`alter table study_reminders drop column last_sent_day`);

    const drift = await findSchemaDrift(db);

    expect(drift.missingTables).toEqual(["review_settings"]);
    expect(drift.missingColumns).toEqual(["study_reminders.last_sent_day"]);
    expect(drift.typeMismatches).toEqual([]);
    expect(drift.nullabilityMismatches).toEqual([]);
    expect(drift.missingIndexes).toEqual([]);
    expect(drift.missingConstraints).toEqual([]);
  }, 60_000);

  it("report a vector column with the wrong dimension", async () => {
    const db = await pushedDb();
    await db.execute(sql`drop index if exists vocab_embedding_hnsw_idx`);
    await db.execute(sql`alter table vocab_items alter column embedding type vector(1536)`);

    const drift = await findSchemaDrift(db);

    expect(drift.typeMismatches).toEqual(["vocab_items.embedding (expected vector(768), found vector(1536))"]);
  }, 60_000);

  it("report missing indexes, uniqueness and constraints", async () => {
    const db = await pushedDb();
    await db.execute(sql`drop index access_invitations_pending_email_uidx`);
    await db.execute(sql`create index access_invitations_pending_email_uidx on access_invitations (email)`);
    await db.execute(sql`drop index access_invitations_status_idx`);
    const [fk] = (
      await db.execute<{ name: string }>(sql`select conname as name from pg_constraint
        where contype = 'f' and conrelid = 'review_settings'::regclass`)
    ).rows;
    await db.execute(sql.raw(`alter table review_settings drop constraint "${fk.name}"`));

    const drift = await findSchemaDrift(db);

    expect(drift.missingIndexes).toEqual([
      "access_invitations.access_invitations_status_idx",
      "access_invitations.access_invitations_pending_email_uidx (not unique)",
    ]);
    expect(drift.missingConstraints).toEqual([`review_settings.${fk.name}`]);
    expect(hasDrift(drift)).toBe(true);
  }, 60_000);

  it("report a column whose NOT NULL rule differs", async () => {
    const db = await pushedDb();
    await db.execute(sql`alter table users alter column email drop not null`);

    const drift = await findSchemaDrift(db);

    expect(drift.nullabilityMismatches).toEqual(["users.email (expected not null, found nullable)"]);
    expect(hasDrift(drift)).toBe(true);
  }, 60_000);
});
