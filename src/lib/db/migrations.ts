import "server-only";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";

/**
 * Helpers for moving a database that was set up with `drizzle-kit push` onto versioned
 * migrations. The first migration (0000_baseline) creates the whole schema; a database
 * that already has it is "baselined": we check its schema matches the baseline SQL,
 * then record 0000 as applied so `pnpm db:migrate` only runs newer migrations.
 */

export const MIGRATIONS_FOLDER = path.join(process.cwd(), "migrations");
const MIGRATIONS_SCHEMA = "drizzle";
const MIGRATIONS_TABLE = "__drizzle_migrations";

/** The slice of a Drizzle database these helpers need (Neon HTTP and PGlite both fit). */
export interface SqlExecutor {
  execute(query: ReturnType<typeof sql>): Promise<unknown>;
}

interface JournalEntry {
  idx: number;
  when: number;
  tag: string;
}

/**
 * What the drift check compares, read from the Postgres catalog with the same queries on both
 * sides: the live database and a scratch PGlite database built from the baseline SQL. Postgres
 * prints the definitions itself (format_type, pg_get_indexdef, pg_get_constraintdef), so every
 * detail it stores is compared: key and INCLUDE columns, opclasses, WHERE predicates with their
 * literals, deferrability, ON UPDATE / ON DELETE, NOT VALID, referenced schema, CHECK expressions
 * and column defaults.
 */
export interface Catalog {
  columns: Map<string, Map<string, { type: string; notNull: boolean; default: string }>>;
  /** Keyed "<table>.<name>" (names are only unique per table); a primary key is "<table>.<pk>". */
  objects: Map<string, { kind: "index" | "constraint"; definition: string }>;
}

export interface SchemaDrift {
  missingTables: string[];
  missingColumns: string[];
  typeMismatches: string[];
  nullabilityMismatches: string[];
  /**
   * Columns the baseline does not create that are NOT NULL without a default: the app's
   * inserts do not set them, so every insert into that table would fail.
   */
  blockingExtraColumns: string[];
  /** Columns whose DEFAULT, identity or generated expression differs from the baseline. */
  defaultMismatches: string[];
  /** Baseline indexes the database lacks, has defined differently, or has left invalid. */
  missingIndexes: string[];
  /** Baseline primary key, foreign key, unique and check constraints the database lacks or defines differently. */
  missingConstraints: string[];
}

function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  return ((result as { rows?: T[] } | null)?.rows ?? []) as T[];
}

/** The hash Drizzle's migrator records for a migration: sha256 of its SQL file. */
function migrationHash(folder: string, tag: string): string {
  return createHash("sha256").update(readFileSync(path.join(folder, `${tag}.sql`)).toString()).digest("hex");
}

function readJournal(folder: string): JournalEntry[] {
  const journal = JSON.parse(readFileSync(path.join(folder, "meta/_journal.json"), "utf8")) as {
    entries: JournalEntry[];
  };
  return journal.entries;
}

/** How many migrations the folder's journal lists. */
export function countMigrations(folder = MIGRATIONS_FOLDER): number {
  return readJournal(folder).length;
}

/** The baseline entry with the hash Drizzle's migrator computes for it. */
export function readBaseline(folder = MIGRATIONS_FOLDER): { tag: string; when: number; hash: string } {
  const [first] = readJournal(folder);
  if (!first) throw new Error(`No migrations found in ${folder}.`);
  return { tag: first.tag, when: first.when, hash: migrationHash(folder, first.tag) };
}

/** Table names the baseline creates, from its snapshot. */
function baselineTables(folder: string): string[] {
  const [first] = readJournal(folder);
  const snapshotFile = `${String(first.idx).padStart(4, "0")}_snapshot.json`;
  const snapshot = JSON.parse(readFileSync(path.join(folder, "meta", snapshotFile), "utf8")) as {
    tables: Record<string, { name: string }>;
  };
  return Object.values(snapshot.tables).map((table) => table.name);
}

/** Reads columns, indexes and constraints of the public schema (exported for tests). */
export async function readCatalog(db: SqlExecutor): Promise<Catalog> {
  const columns = rowsOf<{
    table_name: string;
    column_name: string;
    type: string;
    not_null: boolean;
    default_expr: string | null;
    identity: string | null;
    generated: string | null;
    domain_default: string | null;
  }>(
    await db.execute(sql`
      select c.relname as table_name, a.attname as column_name,
        format_type(a.atttypid, a.atttypmod)
          || case when a.attcollation <> 0 and a.attcollation <> t.typcollation
               then ' collate ' || coll.collname else '' end as type,
        a.attnotnull as not_null,
        pg_get_expr(d.adbin, d.adrelid) as default_expr,
        a.attidentity::text as identity, a.attgenerated::text as generated,
        case when t.typtype = 'd' then pg_get_expr(t.typdefaultbin, 0) end as domain_default
      from pg_catalog.pg_attribute a
      join pg_catalog.pg_class c on c.oid = a.attrelid
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      join pg_catalog.pg_type t on t.oid = a.atttypid
      left join pg_catalog.pg_collation coll on coll.oid = a.attcollation
      left join pg_catalog.pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
      where n.nspname = 'public' and c.relkind in ('r', 'p') and a.attnum > 0 and not a.attisdropped
    `),
  );
  // Indexes that back a primary key, unique or exclusion constraint are compared as that constraint.
  const indexes = rowsOf<{ table_name: string; name: string; definition: string; valid: boolean }>(
    await db.execute(sql`
      select t.relname as table_name, i.relname as name, pg_get_indexdef(x.indexrelid) as definition,
        x.indisvalid as valid
      from pg_catalog.pg_index x
      join pg_catalog.pg_class i on i.oid = x.indexrelid
      join pg_catalog.pg_class t on t.oid = x.indrelid
      join pg_catalog.pg_namespace n on n.oid = t.relnamespace
      where n.nspname = 'public'
        and not exists (
          select 1 from pg_catalog.pg_constraint con
          where con.conindid = x.indexrelid and con.conrelid = x.indrelid and con.contype in ('p', 'u', 'x')
        )
    `),
  );
  // pg_get_constraintdef leaves out a referenced table's schema when search_path makes it visible,
  // so the FK target's schema is read separately (see below).
  const constraints = rowsOf<{
    table_name: string;
    name: string;
    type: string;
    definition: string;
    ref_schema: string | null;
  }>(
    await db.execute(sql`
      select rel.relname as table_name, con.conname as name, con.contype::text as type,
        pg_get_constraintdef(con.oid) as definition, refn.nspname as ref_schema
      from pg_catalog.pg_constraint con
      join pg_catalog.pg_class rel on rel.oid = con.conrelid
      join pg_catalog.pg_namespace n on n.oid = rel.relnamespace
      left join pg_catalog.pg_class ref on ref.oid = con.confrelid
      left join pg_catalog.pg_namespace refn on refn.oid = ref.relnamespace
      where n.nspname = 'public' and con.contype in ('p', 'u', 'f', 'c', 'x')
    `),
  );

  const catalog: Catalog = { columns: new Map(), objects: new Map() };
  for (const row of columns) {
    const table = catalog.columns.get(row.table_name) ?? new Map();
    const extras = [
      row.identity ? `identity ${row.identity}` : "",
      row.generated ? `generated ${row.generated}` : "",
      // A column of a domain with a DEFAULT gets that value when an insert omits it.
      row.default_expr || !row.domain_default ? "" : `domain default ${row.domain_default}`,
    ].filter(Boolean);
    table.set(row.column_name, {
      type: row.type,
      notNull: Boolean(row.not_null),
      default: [row.default_expr ?? "", ...extras].filter(Boolean).join(" ") || "none",
    });
    catalog.columns.set(row.table_name, table);
  }
  for (const row of indexes) {
    // Drop the index's own name so a definition reads the same on both sides.
    const definition = row.definition.replace(/^(CREATE (?:UNIQUE )?INDEX )(?:"(?:[^"]|"")+"|\S+) ON /, "$1ON ");
    catalog.objects.set(`${row.table_name}.${row.name}`, {
      kind: "index",
      definition: row.valid ? definition : `${definition} (INVALID)`,
    });
  }
  for (const row of constraints) {
    const key = row.type === "p" ? `${row.table_name}.<pk>` : `${row.table_name}.${row.name}`;
    // Whether the target prints schema-qualified depends on search_path, so drop the printed
    // qualifier and name the target schema explicitly.
    const definition = row.ref_schema
      ? `${row.definition.replace(/REFERENCES (?:"(?:[^"]|"")+"|[^\s."(]+)\./, "REFERENCES ")} [target schema ${row.ref_schema}]`
      : row.definition;
    catalog.objects.set(key, { kind: "constraint", definition });
  }
  return catalog;
}

const referenceCatalogs = new Map<string, Promise<Catalog>>();

/** The catalog of a scratch in-process Postgres (PGlite + pgvector) that ran the baseline SQL. */
function referenceCatalog(folder: string): Promise<Catalog> {
  let catalog = referenceCatalogs.get(folder);
  if (!catalog) {
    catalog = (async () => {
      const [{ PGlite }, { vector }, { drizzle }] = await Promise.all([
        import("@electric-sql/pglite"),
        import("@electric-sql/pglite-pgvector"),
        import("drizzle-orm/pglite"),
      ]);
      const pg = new PGlite({ extensions: { vector } });
      try {
        const [first] = readJournal(folder);
        await pg.exec(readFileSync(path.join(folder, `${first.tag}.sql`), "utf8"));
        return await readCatalog(drizzle({ client: pg }));
      } finally {
        await pg.close();
      }
    })();
    catalog.catch(() => referenceCatalogs.delete(folder));
    referenceCatalogs.set(folder, catalog);
  }
  return catalog;
}

/**
 * Everything the baseline creates that the database lacks or has differently: tables,
 * columns, column types (incl. vector dimensions), NOT NULL rules, defaults, indexes and
 * constraints. Extra objects the baseline does not create are not reported, except columns that
 * are NOT NULL without a default (they would make every insert into the table fail).
 */
export async function findSchemaDrift(db: SqlExecutor, folder = MIGRATIONS_FOLDER): Promise<SchemaDrift> {
  const [want, have] = await Promise.all([referenceCatalog(folder), readCatalog(db)]);
  const drift: SchemaDrift = {
    missingTables: [],
    missingColumns: [],
    typeMismatches: [],
    nullabilityMismatches: [],
    blockingExtraColumns: [],
    defaultMismatches: [],
    missingIndexes: [],
    missingConstraints: [],
  };
  for (const [table, columns] of want.columns) {
    const actual = have.columns.get(table);
    if (!actual) {
      drift.missingTables.push(table);
      continue;
    }
    for (const [name, found] of actual) {
      if (!columns.has(name) && found.notNull && found.default === "none") {
        drift.blockingExtraColumns.push(`${table}.${name} (not null, no default)`);
      }
    }
    for (const [name, column] of columns) {
      const found = actual.get(name);
      const key = `${table}.${name}`;
      if (!found) drift.missingColumns.push(key);
      else if (found.type !== column.type) drift.typeMismatches.push(`${key} (expected ${column.type}, found ${found.type})`);
      else {
        if (found.notNull !== column.notNull) {
          const label = (notNull: boolean) => (notNull ? "not null" : "nullable");
          drift.nullabilityMismatches.push(`${key} (expected ${label(column.notNull)}, found ${label(found.notNull)})`);
        }
        if (found.default !== column.default) {
          drift.defaultMismatches.push(`${key} (expected default ${column.default}, found ${found.default})`);
        }
      }
    }
  }
  for (const [key, object] of want.objects) {
    if (!have.columns.has(key.slice(0, key.indexOf(".")))) continue; // already reported as a missing table
    const found = have.objects.get(key);
    const list = object.kind === "index" ? drift.missingIndexes : drift.missingConstraints;
    if (!found || found.kind !== object.kind) list.push(key);
    else if (found.definition !== object.definition) list.push(`${key} (expected ${object.definition}, found ${found.definition})`);
  }
  return drift;
}

export function hasDrift(drift: SchemaDrift): boolean {
  return (
    drift.missingTables.length +
      drift.missingColumns.length +
      drift.typeMismatches.length +
      drift.nullabilityMismatches.length +
      drift.blockingExtraColumns.length +
      drift.defaultMismatches.length +
      drift.missingIndexes.length +
      drift.missingConstraints.length >
    0
  );
}

/**
 * How the database relates to the migrations:
 * - "empty": none of the baseline's tables exist, so `db:migrate` builds everything;
 * - "needs-baseline": tables exist (made by `db:push`) but no migration is recorded, so
 *   `db:migrate` would replay CREATE TABLE and fail; run `db:baseline` first;
 * - "migrated": migrations are recorded and `db:migrate` only runs newer ones;
 * - "foreign-ledger": the recorded rows are not this repo's journal in order (another
 *   project's ledger, a different baseline, or an applied migration whose SQL file changed),
 *   so nothing should run.
 */
export async function migrationState(
  db: SqlExecutor,
  folder = MIGRATIONS_FOLDER,
): Promise<"empty" | "needs-baseline" | "migrated" | "foreign-ledger"> {
  const applied = await appliedMigrations(db);
  if (applied.length > 0) {
    // Drizzle skips every migration older than the newest recorded row, so a ledger written by
    // another project would make `db:migrate` silently do nothing. Every recorded row must be
    // the journal entry at the same position, so a foreign row after our baseline is caught too.
    const journal = readJournal(folder);
    const isJournalPrefix =
      applied.length <= journal.length &&
      applied.every((row, i) => row.createdAt === journal[i].when && row.hash === migrationHash(folder, journal[i].tag));
    return isJournalPrefix ? "migrated" : "foreign-ledger";
  }
  const { columns } = await readCatalog(db);
  const hasAnyBaselineTable = baselineTables(folder).some((table) => columns.has(table));
  return hasAnyBaselineTable ? "needs-baseline" : "empty";
}

/** Migrations Drizzle has recorded as applied, oldest first. */
export async function appliedMigrations(db: SqlExecutor): Promise<{ hash: string; createdAt: number }[]> {
  const exists = rowsOf<{ exists: boolean }>(
    await db.execute(sql`
      select exists (
        select 1 from information_schema.tables
        where table_schema = ${MIGRATIONS_SCHEMA} and table_name = ${MIGRATIONS_TABLE}
      ) as "exists"
    `),
  );
  if (!exists[0]?.exists) return [];
  const rows = rowsOf<{ hash: string; created_at: string | number }>(
    await db.execute(
      sql`select hash, created_at from ${sql.identifier(MIGRATIONS_SCHEMA)}.${sql.identifier(MIGRATIONS_TABLE)} order by created_at`,
    ),
  );
  return rows.map((row) => ({ hash: row.hash, createdAt: Number(row.created_at) }));
}

/**
 * Records the baseline as applied, in the same table and shape Drizzle's migrator uses.
 * Does nothing when any migration is already recorded.
 */
export async function markBaselineApplied(db: SqlExecutor, folder = MIGRATIONS_FOLDER): Promise<boolean> {
  if ((await appliedMigrations(db)).length > 0) return false;
  const baseline = readBaseline(folder);
  await db.execute(sql`create schema if not exists ${sql.identifier(MIGRATIONS_SCHEMA)}`);
  await db.execute(sql`
    create table if not exists ${sql.identifier(MIGRATIONS_SCHEMA)}.${sql.identifier(MIGRATIONS_TABLE)} (
      id serial primary key,
      hash text not null,
      created_at bigint
    )
  `);
  const ledger = sql`${sql.identifier(MIGRATIONS_SCHEMA)}.${sql.identifier(MIGRATIONS_TABLE)}`;
  // Every migration has its own journal timestamp, so created_at is unique in a healthy ledger.
  // The index makes a second, concurrent baseline run conflict and insert nothing.
  try {
    await db.execute(
      sql`create unique index if not exists ${sql.identifier(`${MIGRATIONS_TABLE}_created_at_uidx`)} on ${ledger} (created_at)`,
    );
  } catch (error) {
    // A concurrent run can create the same index first (unique violation on the catalog).
    if ((error as { code?: string }).code !== "23505") throw error;
  }
  const inserted = rowsOf<{ id: number }>(
    await db.execute(sql`
      insert into ${ledger} ("hash", "created_at")
      select ${baseline.hash}, ${baseline.when}
      where not exists (select 1 from ${ledger})
      on conflict (created_at) do nothing
      returning id
    `),
  );
  return inserted.length > 0;
}
