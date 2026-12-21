import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";

/**
 * Helpers for moving a database that was set up with `drizzle-kit push` onto versioned
 * migrations. The first migration (0000_baseline) creates the whole schema; a database
 * that already has it is "baselined": we check its tables and columns match the snapshot,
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

interface SnapshotTable {
  name: string;
  schema: string;
  columns: Record<string, { name: string; type: string; notNull: boolean }>;
  indexes: Record<string, { name: string; isUnique: boolean }>;
  foreignKeys: Record<string, { name: string }>;
  uniqueConstraints: Record<string, { name: string }>;
  compositePrimaryKeys: Record<string, { name: string }>;
  checkConstraints: Record<string, { name: string }>;
}

/** Postgres truncates identifiers to 63 bytes, so pushed objects carry the truncated name. */
const pgName = (name: string) => name.slice(0, 63);

export interface SchemaDrift {
  missingTables: string[];
  missingColumns: string[];
  typeMismatches: string[];
  nullabilityMismatches: string[];
  /** Indexes (incl. unique ones) the baseline creates but the database lacks or has non-unique. */
  missingIndexes: string[];
  /** Foreign key, unique, primary key and check constraints the baseline creates but the database lacks. */
  missingConstraints: string[];
}

function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  return ((result as { rows?: T[] } | null)?.rows ?? []) as T[];
}

function readJournal(folder: string): JournalEntry[] {
  const journal = JSON.parse(readFileSync(path.join(folder, "meta/_journal.json"), "utf8")) as {
    entries: JournalEntry[];
  };
  return journal.entries;
}

/** The baseline entry with the hash Drizzle's migrator computes for it. */
export function readBaseline(folder = MIGRATIONS_FOLDER): { tag: string; when: number; hash: string } {
  const [first] = readJournal(folder);
  if (!first) throw new Error(`No migrations found in ${folder}.`);
  const query = readFileSync(path.join(folder, `${first.tag}.sql`)).toString();
  return { tag: first.tag, when: first.when, hash: createHash("sha256").update(query).digest("hex") };
}

function readBaselineSnapshot(folder: string): SnapshotTable[] {
  const [first] = readJournal(folder);
  const snapshotFile = `${String(first.idx).padStart(4, "0")}_snapshot.json`;
  const snapshot = JSON.parse(readFileSync(path.join(folder, "meta", snapshotFile), "utf8")) as {
    tables: Record<string, SnapshotTable>;
  };
  return Object.values(snapshot.tables);
}

/** Postgres reports user-defined types (pgvector) as USER-DEFINED; compare on the base name. */
function sameType(snapshotType: string, dataType: string, udtName: string): boolean {
  const lowered = snapshotType.toLowerCase();
  if (lowered.endsWith("[]")) {
    // Arrays report data_type ARRAY and the element type as udt_name with a leading "_".
    return dataType.toUpperCase() === "ARRAY" && sameType(lowered.slice(0, -2), udtName.replace(/^_/, ""), udtName.replace(/^_/, ""));
  }
  const want = lowered.replace(/\(.*\)$/, "");
  const got = dataType.toLowerCase();
  if (want === got || want === udtName.toLowerCase()) return true;
  const aliases: Record<string, string[]> = {
    timestamp: ["timestamp without time zone"],
    "timestamp with time zone": ["timestamp with time zone"],
    serial: ["integer"],
    "double precision": ["double precision"],
  };
  return aliases[want]?.includes(got) ?? false;
}

type ColumnInfo = { dataType: string; udtName: string; notNull: boolean; formatted: string };

async function publicColumns(db: SqlExecutor): Promise<Map<string, Map<string, ColumnInfo>>> {
  // format_type keeps type modifiers such as vector(768), which information_schema drops.
  const rows = rowsOf<{
    table_name: string;
    column_name: string;
    data_type: string;
    udt_name: string;
    is_nullable: string;
    formatted: string;
  }>(
    await db.execute(sql`
      select c.table_name, c.column_name, c.data_type, c.udt_name, c.is_nullable,
        format_type(a.atttypid, a.atttypmod) as formatted
      from information_schema.columns c
      join pg_catalog.pg_attribute a
        on a.attrelid = format('%I.%I', c.table_schema, c.table_name)::regclass
       and a.attname = c.column_name
      where c.table_schema = 'public'
    `),
  );
  const columnsByTable = new Map<string, Map<string, ColumnInfo>>();
  for (const row of rows) {
    const columns = columnsByTable.get(row.table_name) ?? new Map<string, ColumnInfo>();
    columns.set(row.column_name, {
      dataType: row.data_type,
      udtName: row.udt_name,
      notNull: row.is_nullable === "NO",
      formatted: row.formatted,
    });
    columnsByTable.set(row.table_name, columns);
  }
  return columnsByTable;
}

/** A vector column must also match its dimension, which the base type name alone hides. */
function sameModifier(snapshotType: string, formatted: string): boolean {
  const lowered = snapshotType.toLowerCase();
  if (!lowered.startsWith("vector(")) return true;
  return lowered === formatted.toLowerCase();
}

/** Index names (with uniqueness) and constraint names in the public schema. */
async function publicIndexesAndConstraints(db: SqlExecutor) {
  const indexes = rowsOf<{ name: string; is_unique: boolean }>(
    await db.execute(sql`
      select i.relname as name, x.indisunique as is_unique
      from pg_catalog.pg_index x
      join pg_catalog.pg_class i on i.oid = x.indexrelid
      join pg_catalog.pg_namespace n on n.oid = i.relnamespace
      where n.nspname = 'public'
    `),
  );
  const constraints = rowsOf<{ name: string }>(
    await db.execute(sql`
      select con.conname as name
      from pg_catalog.pg_constraint con
      join pg_catalog.pg_namespace n on n.oid = con.connamespace
      where n.nspname = 'public'
    `),
  );
  return {
    indexes: new Map(indexes.map((row) => [row.name, Boolean(row.is_unique)])),
    constraints: new Set(constraints.map((row) => row.name)),
  };
}

/**
 * Everything the baseline creates that the database lacks or has differently: tables,
 * columns, column types (incl. vector dimensions), NOT NULL rules, indexes and constraints.
 */
export async function findSchemaDrift(db: SqlExecutor, folder = MIGRATIONS_FOLDER): Promise<SchemaDrift> {
  const columnsByTable = await publicColumns(db);
  const existing = await publicIndexesAndConstraints(db);
  const drift: SchemaDrift = {
    missingTables: [],
    missingColumns: [],
    typeMismatches: [],
    nullabilityMismatches: [],
    missingIndexes: [],
    missingConstraints: [],
  };
  for (const table of readBaselineSnapshot(folder)) {
    const actual = columnsByTable.get(table.name);
    if (!actual) {
      drift.missingTables.push(table.name);
      continue;
    }
    for (const column of Object.values(table.columns)) {
      const found = actual.get(column.name);
      if (!found) drift.missingColumns.push(`${table.name}.${column.name}`);
      else if (!sameType(column.type, found.dataType, found.udtName) || !sameModifier(column.type, found.formatted)) {
        drift.typeMismatches.push(`${table.name}.${column.name} (expected ${column.type}, found ${found.formatted})`);
      } else if (Boolean(column.notNull) !== found.notNull) {
        drift.nullabilityMismatches.push(
          `${table.name}.${column.name} (expected ${column.notNull ? "not null" : "nullable"}, found ${found.notNull ? "not null" : "nullable"})`,
        );
      }
    }
    for (const index of Object.values(table.indexes)) {
      const unique = existing.indexes.get(pgName(index.name));
      if (unique === undefined) drift.missingIndexes.push(`${table.name}.${index.name}`);
      else if (index.isUnique && !unique) drift.missingIndexes.push(`${table.name}.${index.name} (not unique)`);
    }
    const constraintNames = [
      ...Object.values(table.foreignKeys),
      ...Object.values(table.uniqueConstraints),
      ...Object.values(table.compositePrimaryKeys),
      ...Object.values(table.checkConstraints),
    ].map((constraint) => constraint.name);
    for (const name of constraintNames) {
      if (!existing.constraints.has(pgName(name))) drift.missingConstraints.push(`${table.name}.${name}`);
    }
  }
  return drift;
}

export function hasDrift(drift: SchemaDrift): boolean {
  return (
    drift.missingTables.length +
      drift.missingColumns.length +
      drift.typeMismatches.length +
      drift.nullabilityMismatches.length +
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
 * - "migrated": migrations are recorded and `db:migrate` only runs newer ones.
 */
export async function migrationState(
  db: SqlExecutor,
  folder = MIGRATIONS_FOLDER,
): Promise<"empty" | "needs-baseline" | "migrated"> {
  if ((await appliedMigrations(db)).length > 0) return "migrated";
  const existing = await publicColumns(db);
  const hasAnyBaselineTable = readBaselineSnapshot(folder).some((table) => existing.has(table.name));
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
  await db.execute(
    sql`insert into ${sql.identifier(MIGRATIONS_SCHEMA)}.${sql.identifier(MIGRATIONS_TABLE)} ("hash", "created_at") values (${baseline.hash}, ${baseline.when})`,
  );
  return true;
}
