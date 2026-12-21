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
  columns: Record<string, { name: string; type: string; notNull: boolean; primaryKey?: boolean }>;
  indexes: Record<
    string,
    {
      name: string;
      isUnique: boolean;
      method: string;
      where?: string;
      columns: { expression: string; isExpression: boolean; opclass?: string }[];
    }
  >;
  foreignKeys: Record<
    string,
    { name: string; tableTo: string; columnsFrom: string[]; columnsTo: string[]; onDelete?: string }
  >;
  uniqueConstraints: Record<string, { name: string; columns: string[] }>;
  compositePrimaryKeys: Record<string, { name: string; columns: string[] }>;
  checkConstraints: Record<string, { name: string }>;
}

/** Postgres truncates identifiers to 63 bytes, so pushed objects carry the truncated name. */
const pgName = (name: string) => name.slice(0, 63);

export interface SchemaDrift {
  missingTables: string[];
  missingColumns: string[];
  typeMismatches: string[];
  nullabilityMismatches: string[];
  /** Baseline indexes the database lacks, or has with other columns, method, uniqueness or WHERE. */
  missingIndexes: string[];
  /** Baseline primary key, foreign key, unique and check constraints the database lacks or defines differently. */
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

/** How many migrations the folder's journal lists. */
export function countMigrations(folder = MIGRATIONS_FOLDER): number {
  return readJournal(folder).length;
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

const ON_DELETE: Record<string, string> = { a: "no action", r: "restrict", c: "cascade", n: "set null", d: "set default" };

/** Lowercases a WHERE clause and drops quotes, table prefixes, casts and parentheses for comparison. */
function normalizePredicate(predicate: string | null | undefined, table: string): string {
  if (!predicate) return "";
  return predicate
    .toLowerCase()
    .replaceAll('"', "")
    .replaceAll(`${table}.`, "")
    .replace(/::[a-z ]+/g, "")
    .replace(/[()]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * A comparable description of every index and constraint in the public schema, keyed by
 * "<table>.<name>" (constraint names are only unique per table). Primary keys are also keyed
 * by "<table>.<pk>" because Postgres names a column-level primary key itself.
 */
async function publicIndexesAndConstraints(db: SqlExecutor): Promise<Map<string, string>> {
  const indexes = rowsOf<{
    table_name: string;
    name: string;
    is_unique: boolean;
    method: string;
    columns: string | null;
    opclasses: string | null;
    predicate: string | null;
  }>(
    await db.execute(sql`
      select t.relname as table_name, i.relname as name, x.indisunique as is_unique, am.amname as method,
        (select string_agg(a.attname, ',' order by k.ord)
           from unnest(x.indkey::int2[]) with ordinality k(attnum, ord)
           join pg_catalog.pg_attribute a on a.attrelid = x.indrelid and a.attnum = k.attnum) as columns,
        (select string_agg(o.opcname, ',' order by k.ord)
           from unnest(x.indclass::oid[]) with ordinality k(opc, ord)
           join pg_catalog.pg_opclass o on o.oid = k.opc) as opclasses,
        pg_get_expr(x.indpred, x.indrelid) as predicate
      from pg_catalog.pg_index x
      join pg_catalog.pg_class i on i.oid = x.indexrelid
      join pg_catalog.pg_class t on t.oid = x.indrelid
      join pg_catalog.pg_am am on am.oid = i.relam
      join pg_catalog.pg_namespace n on n.oid = i.relnamespace
      where n.nspname = 'public'
    `),
  );
  const constraints = rowsOf<{
    table_name: string;
    name: string;
    type: string;
    columns: string | null;
    ref_table: string | null;
    ref_columns: string | null;
    on_delete: string;
  }>(
    await db.execute(sql`
      select rel.relname as table_name, con.conname as name, con.contype as type,
        (select string_agg(a.attname, ',' order by k.ord)
           from unnest(con.conkey) with ordinality k(attnum, ord)
           join pg_catalog.pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum) as columns,
        ref.relname as ref_table,
        (select string_agg(a.attname, ',' order by k.ord)
           from unnest(con.confkey) with ordinality k(attnum, ord)
           join pg_catalog.pg_attribute a on a.attrelid = con.confrelid and a.attnum = k.attnum) as ref_columns,
        con.confdeltype as on_delete
      from pg_catalog.pg_constraint con
      join pg_catalog.pg_class rel on rel.oid = con.conrelid
      join pg_catalog.pg_namespace n on n.oid = rel.relnamespace
      left join pg_catalog.pg_class ref on ref.oid = con.confrelid
      where n.nspname = 'public'
    `),
  );

  const found = new Map<string, string>();
  for (const row of indexes) {
    const opclasses = (row.opclasses ?? "").split(",");
    found.set(
      `${row.table_name}.${row.name}`,
      describeIndex(Boolean(row.is_unique), row.method, (row.columns ?? "").split(","), opclasses, normalizePredicate(row.predicate, row.table_name)),
    );
  }
  for (const row of constraints) {
    const description = describeConstraint(row.type, row.columns ?? "", row.ref_table, row.ref_columns, ON_DELETE[row.on_delete]);
    found.set(`${row.table_name}.${row.name}`, description);
    if (row.type === "p") found.set(`${row.table_name}.<pk>`, description);
  }
  return found;
}

function describeIndex(unique: boolean, method: string, columns: string[], opclasses: (string | undefined)[], predicate: string) {
  const parts = columns.map((column, i) => (opclasses[i] ? `${column} ${opclasses[i]}` : column));
  return `${unique ? "unique " : ""}${method} (${parts.join(", ")})${predicate ? ` where ${predicate}` : ""}`;
}

function describeConstraint(
  type: string,
  columns: string,
  refTable?: string | null,
  refColumns?: string | null,
  onDelete?: string,
): string {
  if (type === "p") return `primary key (${columns})`;
  if (type === "u") return `unique (${columns})`;
  if (type === "f") return `foreign key (${columns}) references ${refTable} (${refColumns}) on delete ${onDelete ?? "no action"}`;
  return "check";
}

/** What the baseline expects for each of a table's indexes and constraints, keyed like publicIndexesAndConstraints. */
function expectedIndexesAndConstraints(table: SnapshotTable, live: Map<string, string>): Map<string, string> {
  const expected = new Map<string, string>();
  for (const index of Object.values(table.indexes)) {
    const key = `${table.name}.${pgName(index.name)}`;
    // Opclasses are only compared where the schema names one; otherwise the live default is accepted.
    const liveOpclasses = /\(([^)]*)\)/.exec(live.get(key) ?? "")?.[1].split(", ").map((part) => part.split(" ")[1]) ?? [];
    const opclasses = index.columns.map((column, i) => column.opclass ?? liveOpclasses[i]);
    expected.set(
      key,
      describeIndex(
        index.isUnique,
        index.method,
        index.columns.map((column) => column.expression),
        opclasses,
        normalizePredicate(index.where, table.name),
      ),
    );
  }
  const pkColumns = Object.values(table.columns).filter((column) => column.primaryKey).map((column) => column.name);
  if (pkColumns.length > 0) expected.set(`${table.name}.<pk>`, describeConstraint("p", pkColumns.join(",")));
  for (const pk of Object.values(table.compositePrimaryKeys)) {
    expected.set(`${table.name}.<pk>`, describeConstraint("p", pk.columns.join(",")));
  }
  for (const fk of Object.values(table.foreignKeys)) {
    expected.set(
      `${table.name}.${pgName(fk.name)}`,
      describeConstraint("f", fk.columnsFrom.join(","), fk.tableTo, fk.columnsTo.join(","), fk.onDelete ?? "no action"),
    );
  }
  for (const unique of Object.values(table.uniqueConstraints)) {
    expected.set(`${table.name}.${pgName(unique.name)}`, describeConstraint("u", unique.columns.join(",")));
  }
  for (const check of Object.values(table.checkConstraints)) {
    expected.set(`${table.name}.${pgName(check.name)}`, describeConstraint("c", ""));
  }
  return expected;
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
    const indexKeys = new Set(Object.values(table.indexes).map((index) => `${table.name}.${pgName(index.name)}`));
    for (const [key, want] of expectedIndexesAndConstraints(table, existing)) {
      const have = existing.get(key);
      const list = indexKeys.has(key) ? drift.missingIndexes : drift.missingConstraints;
      if (have === undefined) list.push(key);
      else if (have !== want) list.push(`${key} (expected ${want}, found ${have})`);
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
