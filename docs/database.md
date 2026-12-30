# Database schema and migrations

The schema lives in `src/lib/db/schema.ts` (Drizzle ORM, Postgres on Neon with `pgvector`).
Every change to it ships as a versioned SQL migration in `migrations/`, reviewed in the pull
request and applied with `pnpm db:migrate`.

## Why not `db:push`

`drizzle-kit push` makes the database match whatever `schema.ts` is checked out. Run from a
branch that is behind `main`, it drops the tables `main` added (this nearly removed
`review_settings` in December 2026). Migrations only ever move forward, and the SQL is in the
diff for review.

## Changing the schema

1. Edit `src/lib/db/schema.ts`.
2. Run `pnpm db:generate --name <what_changed>`. It writes `migrations/NNNN_<what_changed>.sql`
   and updates `migrations/meta/`.
3. Read the SQL. Rename-or-drop prompts and data backfills need care; add hand-written SQL to
   the file if a backfill is needed.
4. Commit the schema change and the migration together. The test
   `src/lib/__tests__/db-migrations.test.ts` fails if `schema.ts` has changes with no migration.
5. Run `pnpm db:migrate` against production from a machine that can reach Neon. A migration
   that only adds (a new table, index or nullable column) runs **before** the merge, because
   merging deploys the code that reads it and the running code ignores it. One that removes or
   renames something runs after the code that used it is gone.

## Commands

| Command | What it does |
| :--- | :--- |
| `pnpm db:generate` | Writes a migration for the difference between `schema.ts` and the last snapshot |
| `pnpm db:migrate` | Applies migrations the database has not recorded yet (`drizzle.__drizzle_migrations`). Refuses on a `db:push` database that has no recorded migrations, and asks for `db:baseline` first |
| `pnpm db:baseline` | One-time, for a database created with `db:push`: checks it matches `0000_baseline` and records that migration as applied (see below for what it compares). Does nothing on an empty or already migrated database. `--dry-run` only checks |
| `pnpm db:push` | Local throwaway databases only |

## One-time switch for an existing database

Production was created with `db:push`, so its tables already exist and `0000_baseline` must be
recorded rather than run:

```bash
export DATABASE_URL='postgres://...'   # the production database; an exported value wins over .env.local
pnpm db:baseline --dry-run   # lists every difference from the baseline schema
pnpm db:baseline             # records 0000_baseline as applied
pnpm db:migrate              # "Applied 0 migration(s)" confirms the switch
```

The check builds the baseline in a scratch in-process Postgres (PGlite + pgvector) and reads
the same catalog queries from both databases. Postgres prints each definition itself
(`format_type`, `pg_get_indexdef`, `pg_get_constraintdef`, column defaults), so a same-named
index or constraint that differs in any stored detail counts as drift: key or `INCLUDE` columns,
`WHERE` predicates and their literals, `DEFERRABLE`, `ON DELETE` / `ON UPDATE`, `NOT VALID`,
the referenced schema (whatever the search_path), `CHECK` expressions, and invalid indexes. Objects the baseline does not
create are ignored, except a column that is NOT NULL without a default, which would make
every insert into its table fail. Definitions are compared as Postgres prints them, so an
equivalent but differently written default (for example `CURRENT_TIMESTAMP` instead of
`now()`) also counts as drift: the check stops, and you set the baseline's definition.

`db:baseline` and `db:migrate` also refuse a database whose `drizzle.__drizzle_migrations`
already has rows that are not this repo's journal in order (another project's ledger, or a
migration whose SQL file was edited after it ran), because Drizzle would otherwise skip
migrations without an error.

The baseline step only writes one row to `drizzle.__drizzle_migrations`; it never changes app
tables.
Run it from one terminal, with nothing else writing migrations to the same database, since it
checks the ledger and inserts the row in separate statements.

### Bringing an older database up to date

`db:baseline` checks the database against `0000_baseline` and records only that migration, so
run it from `main` even when `main` has later migrations: `db:migrate` then applies them. Only
the reconciling push below must come from a checkout whose journal lists only `0000_baseline`,
because a push from a later checkout would also create what the later migrations add, and
`db:migrate` would then fail trying to create it again.

If the dry run reports drift, the database is behind the baseline schema (for example it
predates the invitation or OAuth tables). Reconcile it once, before the baseline, with a
reviewed push from a baseline-only checkout, then go back to `main` for the check, so the
current drift check (with every rule above) decides whether the baseline is recorded:

```bash
git checkout main && git pull
# Push from a checkout whose journal lists only 0000_baseline. When main already lists more,
# check out the commit that added migrations/ (the "Switch the database to versioned Drizzle
# migrations" merge) for the push only.
# Chained with && so a failed check stops everything after it, even when pasted at once.
node -e "const j=require('./migrations/meta/_journal.json');if(j.entries.length!==1){console.error('journal has',j.entries.length,'migrations: use a baseline-only checkout');process.exit(1)}" \
  && pnpm drizzle-kit push --strict --verbose \
  && git checkout main \
  && pnpm db:baseline --dry-run \
  && pnpm db:baseline \
  && pnpm db:migrate
# push prints the SQL and asks before running it; the dry run must report no drift.
```

Keep the exported `DATABASE_URL` from above for every step: `drizzle-kit` reads
`drizzle.config.ts`, which falls back to `.env.local` and then to a localhost URL, while the
scripts also read `.env`. With the variable exported, all of them target the same database.

Never push from a feature branch: it drops what `main` added.

Read the printed SQL before you accept it: it should only add the missing tables, columns,
indexes and constraints. If it wants to drop or rename anything, stop and write that change
as a reviewed repair (below). This is the only time `push` touches production; after the
baseline every change goes through `db:generate` and `db:migrate`.

#### Repairing an object that differs

A migration cannot fix drift at this point: `db:migrate` refuses a database with no recorded
migrations, and `db:baseline` records only `0000`. When the dry run
reports an existing index, constraint or default that differs (for example
`access_invitations_pending_email_uidx` without its `WHERE status = 'pending'`), repair it by
hand on the same database, in one transaction, using the statement from
`migrations/0000_baseline.sql`:

```bash
grep -n 'access_invitations_pending_email_uidx' migrations/0000_baseline.sql   # copy the exact statement
psql "$DATABASE_URL" --single-transaction -v ON_ERROR_STOP=1 <<'SQL'
DROP INDEX access_invitations_pending_email_uidx;
CREATE UNIQUE INDEX "access_invitations_pending_email_uidx" ON "access_invitations" USING btree ("email") WHERE "access_invitations"."status" = 'pending';
SQL
pnpm db:baseline --dry-run   # must now report no drift before you record the baseline
```

Check first that the data fits the baseline definition (for a unique index: no duplicate
rows it would reject), or the `CREATE` fails and the transaction rolls back. Constraints and
defaults work the same way (`ALTER TABLE ... DROP CONSTRAINT` / `ADD CONSTRAINT`,
`ALTER COLUMN ... SET DEFAULT`), always with the baseline's exact definition.

`pnpm db:migrate` runs all pending migrations and their journal rows in one transaction (over
Neon's WebSocket driver), so a failed migration leaves the database as it was.

## Tests

SQL is tested against PGlite (Postgres compiled to WebAssembly, with `pgvector`) inside Vitest,
so queries, constraints and migrations run on a real Postgres without a server. See
`src/lib/__tests__/db-migrations.test.ts`, `progress-sql.test.ts` and `profile-media-sql.test.ts`.
