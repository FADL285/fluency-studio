// @vitest-environment node
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, describe, expect, it } from "vitest";
import { buildAiCacheKey } from "@/lib/ai/cache-key";
import {
  appliedMigrations,
  countMigrations,
  findSchemaDrift,
  hasDrift,
  markBaselineApplied,
  migrationState,
  MIGRATIONS_FOLDER,
  readCatalog,
} from "@/lib/db/migrations";
import * as schema from "@/lib/db/schema";

/** Each test gets its own in-process Postgres with pgvector. */
const open: PGlite[] = [];
async function freshDb() {
  const pg = new PGlite({ extensions: { vector } });
  open.push(pg);
  return drizzle({ client: pg, schema });
}

/**
 * A database set up the old way, by pushing a schema without migrations: by default the
 * schema as it was at the baseline (production was pushed then baselined), or `"current"`
 * for schema.ts as it is now.
 */
async function pushedDb(target: "baseline" | "current" = "baseline") {
  const db = await freshDb();
  await db.execute(sql`create extension if not exists vector`);
  const { generateDrizzleJson, generateMigration } = await import("drizzle-kit/api");
  const wanted =
    target === "current"
      ? generateDrizzleJson(schema)
      : JSON.parse(readFileSync(path.join(MIGRATIONS_FOLDER, "meta/0000_snapshot.json"), "utf8"));
  const statements = await generateMigration(generateDrizzleJson({}), wanted);
  for (const statement of statements) await db.execute(sql.raw(statement));
  return db;
}

/** A database that has every migration before `tag`, to try that migration on existing data. */
async function migratedBefore(tag: string) {
  const db = await freshDb();
  const folder = mkdtempSync(path.join(tmpdir(), "migrations-"));
  try {
    cpSync(MIGRATIONS_FOLDER, folder, { recursive: true });
    const journalPath = path.join(folder, "meta/_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf8"));
    journal.entries = journal.entries.filter((entry: { tag: string }) => entry.tag < tag);
    writeFileSync(journalPath, JSON.stringify(journal));
    await migrate(db, { migrationsFolder: folder });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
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
    expect(await appliedMigrations(db)).toHaveLength(countMigrations());
  }, 60_000);

  it("build the same schema as schema.ts when every migration runs", async () => {
    // Catches a migration SQL file edited by hand so it no longer matches schema.ts.
    const migrated = await freshDb();
    await migrate(migrated, { migrationsFolder: MIGRATIONS_FOLDER });
    const pushed = await pushedDb("current");

    const [fromMigrations, fromSchema] = await Promise.all([readCatalog(migrated), readCatalog(pushed)]);

    expect(fromMigrations).toEqual(fromSchema);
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

    expect(await appliedMigrations(db)).toHaveLength(countMigrations());
    expect(await markBaselineApplied(db)).toBe(false);
    // A racing run that got past the empty-ledger check still cannot add a second baseline row.
    await expect(
      db.execute(sql`insert into drizzle.__drizzle_migrations (hash, created_at)
        select hash, created_at from drizzle.__drizzle_migrations order by id limit 1`),
    ).rejects.toThrow();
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
    expect(drift.defaultMismatches).toEqual([]);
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

  it("report missing or different indexes and constraints", async () => {
    const db = await pushedDb();
    // Same name and still unique, but without the pending-only predicate.
    await db.execute(sql`drop index access_invitations_pending_email_uidx`);
    await db.execute(sql`create unique index access_invitations_pending_email_uidx on access_invitations (email)`);
    await db.execute(sql`drop index access_invitations_status_idx`);
    // Column-level primary key removed while the column stays NOT NULL.
    await db.execute(sql`alter table review_settings drop constraint review_settings_pkey`);
    // FK dropped, and a same-named constraint left on another table.
    await db.execute(sql`alter table review_settings drop constraint review_settings_user_id_users_id_fk`);
    await db.execute(sql`create table decoy (user_id text)`);
    await db.execute(sql`alter table decoy add constraint review_settings_user_id_users_id_fk
      foreign key (user_id) references users (id) on delete cascade`);

    const drift = await findSchemaDrift(db);

    expect(drift.missingIndexes).toEqual([
      "access_invitations.access_invitations_status_idx",
      "access_invitations.access_invitations_pending_email_uidx (expected CREATE UNIQUE INDEX ON public.access_invitations USING btree (email) WHERE (status = 'pending'::text), found CREATE UNIQUE INDEX ON public.access_invitations USING btree (email))",
    ]);
    expect(drift.missingConstraints).toEqual([
      "review_settings.<pk>",
      "review_settings.review_settings_user_id_users_id_fk",
    ]);
    expect(drift.nullabilityMismatches).toEqual([]);
    expect(hasDrift(drift)).toBe(true);
  }, 60_000);

  it("report same-named objects whose details differ", async () => {
    const db = await pushedDb();
    // Predicate literal in another case: it would no longer cover lowercase 'pending' rows.
    await db.execute(sql`drop index access_invitations_pending_email_uidx`);
    await db.execute(sql`create unique index access_invitations_pending_email_uidx on access_invitations (email)
      where status = 'PENDING'`);
    // Lemma moved to INCLUDE, so uniqueness is per user only.
    await db.execute(sql`drop index vocab_user_lemma_uidx`);
    await db.execute(sql`create unique index vocab_user_lemma_uidx on vocab_items (user_id) include (normalized_lemma)`);
    // Left invalid, as a failed CREATE INDEX CONCURRENTLY would.
    await db.execute(sql`update pg_index set indisvalid = false
      where indexrelid = 'access_invitations_status_idx'::regclass`);
    // A deferrable primary key cannot back ON CONFLICT.
    await db.execute(sql`alter table review_settings drop constraint review_settings_pkey`);
    await db.execute(sql`alter table review_settings add primary key (user_id) deferrable`);
    // Same-named FK that points at another schema's users table, unvalidated.
    await db.execute(sql`create schema legacy`);
    await db.execute(sql`create table legacy.users (id text primary key)`);
    await db.execute(sql`alter table review_settings drop constraint review_settings_user_id_users_id_fk`);
    await db.execute(sql`alter table review_settings add constraint review_settings_user_id_users_id_fk
      foreign key (user_id) references legacy.users (id) on delete cascade not valid`);
    // Same-named FK with another ON UPDATE action.
    await db.execute(sql`alter table access_invitations drop constraint access_invitations_invited_by_user_id_users_id_fk`);
    await db.execute(sql`alter table access_invitations add constraint access_invitations_invited_by_user_id_users_id_fk
      foreign key (invited_by_user_id) references users (id) on delete cascade on update cascade`);
    // New invitations would no longer start as pending.
    await db.execute(sql`alter table access_invitations alter column status drop default`);

    const drift = await findSchemaDrift(db);

    expect(drift.missingIndexes.map((entry) => entry.split(" (")[0]).sort()).toEqual([
      "access_invitations.access_invitations_pending_email_uidx",
      "access_invitations.access_invitations_status_idx",
      "vocab_items.vocab_user_lemma_uidx",
    ]);
    expect(drift.missingIndexes.join("\n")).toContain("WHERE (status = 'PENDING'::text)");
    expect(drift.missingIndexes.join("\n")).toContain("INCLUDE (normalized_lemma)");
    expect(drift.missingIndexes.join("\n")).toContain("(INVALID)");
    expect(drift.missingConstraints.map((entry) => entry.split(" (")[0]).sort()).toEqual([
      "access_invitations.access_invitations_invited_by_user_id_users_id_fk",
      "review_settings.<pk>",
      "review_settings.review_settings_user_id_users_id_fk",
    ]);
    const constraints = drift.missingConstraints.join("\n");
    expect(constraints).toContain("DEFERRABLE");
    expect(constraints).toContain("REFERENCES users(id) ON DELETE CASCADE NOT VALID [target schema legacy]");
    expect(constraints).toContain("ON UPDATE CASCADE");
    expect(drift.defaultMismatches).toEqual([
      "access_invitations.status (expected default 'pending'::text, found none)",
    ]);
  }, 60_000);

  it("report a foreign key to another schema even when search_path hides the schema", async () => {
    const db = await pushedDb();
    await db.execute(sql`create schema legacy`);
    await db.execute(sql`create table legacy.users (id text primary key)`);
    await db.execute(sql`insert into legacy.users select id from public.users`);
    await db.execute(sql`alter table review_settings drop constraint review_settings_user_id_users_id_fk`);
    await db.execute(sql`alter table review_settings add constraint review_settings_user_id_users_id_fk
      foreign key (user_id) references legacy.users (id) on delete cascade`);
    await db.execute(sql`set search_path = legacy, public`);

    const drift = await findSchemaDrift(db);

    expect(drift.missingConstraints).toEqual([
      expect.stringMatching(/^review_settings\.review_settings_user_id_users_id_fk \(.*target schema public\].*target schema legacy\]\)$/),
    ]);
  }, 60_000);

  it("report a column whose NOT NULL rule differs", async () => {
    const db = await pushedDb();
    await db.execute(sql`alter table users alter column email drop not null`);

    const drift = await findSchemaDrift(db);

    expect(drift.nullabilityMismatches).toEqual(["users.email (expected not null, found nullable)"]);
    expect(hasDrift(drift)).toBe(true);
  }, 60_000);

  it("report an extra NOT NULL column without a default, and a different collation", async () => {
    const db = await pushedDb();
    await db.execute(sql`alter table review_settings add column legacy_flag text not null default 'x'`);
    await db.execute(sql`alter table review_settings alter column legacy_flag drop default`);
    await db.execute(sql`alter table review_settings add column harmless_note text`);
    // A domain DEFAULT fills the column when an insert omits it, so it does not block.
    await db.execute(sql`create domain defaulted_text as text default 'x'`);
    await db.execute(sql`alter table review_settings add column domain_flag defaulted_text not null`);
    await db.execute(sql`alter table users alter column email type text collate "C"`);

    const drift = await findSchemaDrift(db);

    expect(drift.blockingExtraColumns).toEqual(["review_settings.legacy_flag (not null, no default)"]);
    expect(drift.typeMismatches).toEqual(["users.email (expected text, found text collate C)"]);
  }, 60_000);

  it("treat a ledger that does not start with this repo's baseline as foreign", async () => {
    const db = await freshDb();
    await db.execute(sql`create schema drizzle`);
    await db.execute(sql`create table drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)`);
    await db.execute(sql`insert into drizzle.__drizzle_migrations (hash, created_at) values ('other-project', 9999999999999)`);

    expect(await migrationState(db)).toBe("foreign-ledger");
    expect(await markBaselineApplied(db)).toBe(false);
  }, 60_000);

  it("treat a ledger with a foreign row after this repo's baseline as foreign", async () => {
    const db = await freshDb();
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    expect(await migrationState(db)).toBe("migrated");
    await db.execute(sql`insert into drizzle.__drizzle_migrations (hash, created_at) values ('other-project', 9999999999999)`);

    expect(await migrationState(db)).toBe("foreign-ledger");
  }, 60_000);

  // `pnpm db:migrate` runs Drizzle's transactional migrator over Neon's WebSocket driver. It
  // shares `PgDialect.migrate` (one transaction for pending migrations and journal rows) with
  // the PGlite migrator used here, so this pins the rollback behaviour the script relies on.
  it("roll back a failed migration with its journal row, then apply it on retry", async () => {
    const folder = mkdtempSync(path.join(tmpdir(), "migrations-"));
    try {
      cpSync(MIGRATIONS_FOLDER, folder, { recursive: true });
      const journalPath = path.join(folder, "meta/_journal.json");
      const journal = JSON.parse(readFileSync(journalPath, "utf8"));
      const last = journal.entries.at(-1);
      const idx = journal.entries.length;
      const tag = `${String(idx).padStart(4, "0")}_probe`;
      journal.entries.push({ idx, version: last.version, when: last.when + 1, tag, breakpoints: true });
      writeFileSync(journalPath, JSON.stringify(journal));
      const probe = path.join(folder, `${tag}.sql`);
      writeFileSync(
        probe,
        "CREATE TABLE migration_probe (id integer);--> statement-breakpoint\nSELECT * FROM table_that_does_not_exist;",
      );

      const db = await freshDb();
      await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
      await expect(migrate(db, { migrationsFolder: folder })).rejects.toThrow();

      const probeTable = await db.execute(sql`select to_regclass('public.migration_probe') as t`);
      expect(probeTable.rows[0]).toEqual({ t: null });
      expect(await appliedMigrations(db)).toHaveLength(idx);

      writeFileSync(probe, "CREATE TABLE migration_probe (id integer);");
      await migrate(db, { migrationsFolder: folder });

      expect(await appliedMigrations(db)).toHaveLength(idx + 1);
      const retried = await db.execute(sql`select to_regclass('public.migration_probe')::text as t`);
      expect(retried.rows[0]).toEqual({ t: "migration_probe" });
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }, 60_000);
});

describe("0003_schema_followups on existing data", () => {
  it("merges duplicate weak sounds and coach conversations before adding the unique indexes", async () => {
    const db = await migratedBefore("0003");

    await db.execute(sql`insert into users (id, email, name, email_verified, created_at, updated_at)
      values ('u1', 'u1@example.com', 'Mona', true, now(), now()), ('u2', 'u2@example.com', 'Ali', true, now(), now())`);
    // Mona's "th" sound saved three times by racing requests, plus one other sound; Ali's own "th".
    await db.execute(sql`insert into pronunciation_weaknesses
      (id, user_id, phoneme_or_pattern, example_word, tip_ar, error_count, last_practiced_at, created_at, updated_at) values
      ('w1', 'u1', 'th', 'think', 'حط لسانك', 0, null, '2026-12-01', '2026-12-01'),
      ('w2', 'u1', ' TH ', 'three', 'حط لسانك', 3, '2026-12-10', '2026-12-02', '2026-12-10'),
      ('w3', 'u1', 'th', 'thank', 'حط لسانك', 2, '2026-12-12', '2026-12-03', '2026-12-12'),
      ('w4', 'u1', 'v/w', 'very', 'شفايفك', 1, null, '2026-12-01', '2026-12-01'),
      ('w5', 'u2', 'th', 'think', 'حط لسانك', 4, null, '2026-12-01', '2026-12-01'),
      -- Ali's starter sound saved twice by an older build with its made-up count, never touched.
      ('s1', 'u2', '/v/ vs /f/', 'verify', 'سنانك', 3, null, '2026-12-01', '2026-12-01'),
      ('s2', 'u2', '/v/ vs /f/', 'verify', 'سنانك', 3, null, '2026-12-01', '2026-12-01'),
      -- Created "now" as far as the clock goes: the merged row must still read as written to.
      ('f1', 'u2', 'r', 'river', 'لسانك', 1, null, '2999-01-01', '2999-01-01'),
      ('f2', 'u2', 'r', 'right', 'لسانك', 1, null, '2999-01-01', '2999-01-01')`);
    // Two coach conversations for Mona; the newer one is kept and gets the older one's chat.
    await db.execute(sql`insert into assistant_threads (id, user_id, title, context_type, created_at, updated_at) values
      ('t-old', 'u1', 'Personal RAG AI Coach', 'rag_coach', '2026-12-01', '2026-12-05'),
      ('t-new', 'u1', 'Personal RAG AI Coach', 'rag_coach', '2026-12-01', '2026-12-20'),
      ('t-ali', 'u2', 'Personal RAG AI Coach', 'rag_coach', '2026-12-01', '2026-12-01')`);
    await db.execute(sql`insert into assistant_messages (id, thread_id, role, content, created_at) values
      -- After a reset that raced a chat turn, older code saved the welcome with a random id
      -- and it is not the conversation's first message: it is found by its text.
      ('9b2f6c1e-0d6a-4c1b-9f43-1c7e2b8a5d10', 't-old', 'assistant',
        'أهلاً يا بطل! أنا الكوتش الشخصي بتاعك في Fluency Studio. شايف من بياناتك', '2026-12-03'),
      ('m1', 't-old', 'user', 'How do I improve Task 2?', '2026-12-02'),
      ('welcome-t-new', 't-new', 'assistant', 'أهلاً', '2026-12-01'),
      ('m2', 't-new', 'user', 'Check my essay', '2026-12-20')`);

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const sounds = await db.execute<{ id: string; user_id: string; pattern_key: string; error_count: number; last_practiced_at: string | null; touched: boolean }>(
      sql`select id, user_id, pattern_key, error_count, last_practiced_at::text, updated_at >= created_at + interval '1 millisecond' as touched
        from pronunciation_weaknesses order by id`,
    );
    // The most recently practised copy is kept (its saved mastery goes with that practice), with
    // the summed count, and is marked as written to so the app's starter reset never matches it.
    // The made-up starter counts are reset before adding up, not doubled.
    expect(sounds.rows).toEqual([
      { id: "f1", user_id: "u2", pattern_key: "r", error_count: 2, last_practiced_at: null, touched: true },
      { id: "s1", user_id: "u2", pattern_key: "/v/ vs /f/", error_count: 0, last_practiced_at: null, touched: true },
      { id: "w3", user_id: "u1", pattern_key: "th", error_count: 5, last_practiced_at: "2026-12-12 00:00:00", touched: true },
      { id: "w4", user_id: "u1", pattern_key: "v/w", error_count: 1, last_practiced_at: null, touched: false },
      { id: "w5", user_id: "u2", pattern_key: "th", error_count: 4, last_practiced_at: null, touched: false },
    ]);

    const threads = await db.execute<{ id: string }>(sql`select id from assistant_threads order by id`);
    expect(threads.rows.map((row) => row.id)).toEqual(["t-ali", "t-new"]);
    const messages = await db.execute<{ id: string; thread_id: string }>(
      sql`select id, thread_id from assistant_messages order by created_at, id`,
    );
    expect(messages.rows).toEqual([
      { id: "welcome-t-new", thread_id: "t-new" },
      { id: "m1", thread_id: "t-new" },
      { id: "m2", thread_id: "t-new" },
    ]);

    // From now on the database itself refuses a second copy.
    await expect(
      db.execute(sql`insert into pronunciation_weaknesses (id, user_id, phoneme_or_pattern, example_word, tip_ar)
        values ('w6', 'u1', 'Th', 'this', 'حط لسانك')`),
    ).rejects.toThrow();
    await expect(
      db.execute(sql`insert into assistant_threads (id, user_id, title, context_type)
        values ('t-3', 'u1', 'Personal RAG AI Coach', 'rag_coach')`),
    ).rejects.toThrow();
  }, 60_000);
});

describe("0004_weak_sound_names on existing data", () => {
  it("merges the rows one sound had under two names and leaves other rows alone", async () => {
    const db = await migratedBefore("0004");
    await db.execute(sql`insert into users (id, email, name, email_verified, created_at, updated_at)
      values ('u1', 'u1@example.com', 'Mona', true, now(), now()), ('u2', 'u2@example.com', 'Ali', true, now(), now())`);
    await db.execute(sql`insert into pronunciation_weaknesses
      (id, user_id, phoneme_or_pattern, example_word, tip_ar, error_count, last_practiced_at, created_at, updated_at) values
      ('p1', 'u1', '/p/ vs /b/', 'paper', 'هوا', 2, '2026-12-01', '2026-12-01', '2026-12-02'),
      ('p2', 'u1', '/p/ vs /b/ aspiration', 'plan', 'هوا', 3, '2026-12-10', '2026-12-01', '2026-12-10'),
      ('e1', 'u1', '-ed ending (/t/)', 'worked', 'خفيفة', 1, '2026-12-01', '2026-12-01', '2026-12-01'),
      ('e2', 'u1', '-ed ending (/d/)', 'planned', 'خفيفة', 1, '2026-12-05', '2026-12-01', '2026-12-05'),
      ('s1', 'u2', 'Schwa /ə/ reduction', 'about', 'خفيفة', 1, null, '2026-12-01', '2026-12-01'),
      ('o1', 'u2', '/v/ vs /w/', 'very', 'شفايفك', 4, null, '2026-12-01', '2026-12-01')`);

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const { rows } = await db.execute(sql`select id, phoneme_or_pattern as name, error_count, last_practiced_at::date::text as practised
      from pronunciation_weaknesses order by id`);
    expect(rows).toEqual([
      { id: "e2", name: "-ed ending", error_count: 2, practised: "2026-12-05" },
      { id: "o1", name: "/v/ vs /w/", error_count: 4, practised: null },
      { id: "p1", name: "/p/ vs /b/", error_count: 5, practised: "2026-12-01" },
      { id: "s1", name: "Schwa /ə/", error_count: 1, practised: null },
    ]);
  }, 60_000);
});

describe("0004_weak_sound_names and an untouched starter sound", () => {
  it("keeps the row the learner practised, not the untouched starter with the right name", async () => {
    const db = await migratedBefore("0004");
    await db.execute(sql`insert into users (id, email, name, email_verified, created_at, updated_at)
      values ('u1', 'u1@example.com', 'Mona', true, now(), now())`);
    await db.execute(sql`insert into pronunciation_weaknesses
      (id, user_id, phoneme_or_pattern, example_word, tip_ar, error_count, last_practiced_at, created_at, updated_at) values
      ('starter', 'u1', '/p/ vs /b/', 'paper', 'هوا', 0, null, '2026-12-01', '2026-12-01'),
      ('drilled', 'u1', '/p/ vs /b/ aspiration', 'plan', 'هوا', 3, '2026-12-10', '2026-12-02', '2026-12-10')`);

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const { rows } = await db.execute(sql`select id, phoneme_or_pattern as name, error_count from pronunciation_weaknesses`);
    expect(rows).toEqual([{ id: "drilled", name: "/p/ vs /b/", error_count: 3 }]);
  }, 60_000);
});

describe("0005_learner_data_columns on existing data", () => {
  it("copies what was kept in ai_cache onto the rows it belongs to", async () => {
    const db = await migratedBefore("0005");
    await db.execute(sql`insert into users (id, email, name, email_verified, created_at, updated_at)
      values ('User-1', 'u1@example.com', 'Mona', true, now(), now())`);
    await db.execute(sql`insert into ielts_attempts (id, user_id, section, prompt, user_response, band_score, feedback_ar)
      values ('a1', 'User-1', 'writing_t2', 'p', 'r', 6, 'كويس'), ('a2', 'User-1', 'writing_t2', 'p', 'r', 6, 'كويس')`);
    await db.execute(sql`insert into journal_entries (id, user_id, entry_text) values ('j1', 'User-1', 'Hello there')`);
    await db.execute(sql`insert into media_items (id, user_id, title) values ('media-A1', 'User-1', 'Talk')`);
    await db.execute(sql`insert into pronunciation_weaknesses
      (id, user_id, phoneme_or_pattern, example_word, tip_ar, error_count) values ('w1', 'User-1', '/r/ vs /l/', 'right', 'لسانك', 2)`);
    const fixes = [{ original: "a", improved: "b", reasonAr: "كده أحسن" }];
    const takeaways = [{ phrase: "p", meaningAr: "م", explanationAr: "ش" }];
    const cached = {
      ielts_attempt_meta: ["a1", { modelAnswer: "Better", lineByLineFixes: fixes }],
      journal_meta: ["j1", { keyTakeaways: takeaways }],
      media_meta: ["media-A1", { audioUrl: null, accent: "UK", creatorName: "BBC" }],
      weak_sound_meta: ["User-1::w1", { label: "R and L", masteryScore: 71, drillSentences: [] }],
    } as const;
    for (const [task, [input, response]] of Object.entries(cached)) {
      await db.insert(schema.aiCache).values({ id: task, cacheKey: buildAiCacheKey(task, input), task, model: "system", response });
    }

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const attempts = await db.select().from(schema.ieltsAttempts).orderBy(schema.ieltsAttempts.id);
    expect(attempts[0]).toMatchObject({ modelAnswer: "Better", lineByLineFixes: fixes });
    expect(attempts[1]).toMatchObject({ modelAnswer: null, lineByLineFixes: null });
    expect((await db.select().from(schema.journalEntries))[0].keyTakeaways).toEqual(takeaways);
    expect((await db.select().from(schema.mediaItems))[0]).toMatchObject({
      audioUrl: null, accent: "UK", creatorName: "BBC", comprehensionCheck: null,
    });
    const [sound] = await db.select().from(schema.pronunciationWeaknesses);
    expect(sound).toMatchObject({ label: "R and L", masteryScore: 71, errorCount: 2 });
    expect(sound.updatedAt).toEqual(sound.createdAt);
    expect(await db.select().from(schema.aiCache)).toHaveLength(4);
  }, 60_000);
});
