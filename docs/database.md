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
5. After merge, run `pnpm db:migrate` against production (from a machine that can reach Neon).

## Commands

| Command | What it does |
| :--- | :--- |
| `pnpm db:generate` | Writes a migration for the difference between `schema.ts` and the last snapshot |
| `pnpm db:migrate` | Applies migrations the database has not recorded yet (`drizzle.__drizzle_migrations`). Refuses on a `db:push` database that has no recorded migrations, and asks for `db:baseline` first |
| `pnpm db:baseline` | One-time, for a database created with `db:push`: checks it matches `0000_baseline` (tables, columns, types incl. vector dimensions, NOT NULL, indexes and constraints) and records that migration as applied. Does nothing on an empty or already migrated database. `--dry-run` only checks |
| `pnpm db:push` | Local throwaway databases only |

## One-time switch for an existing database

Production was created with `db:push`, so its tables already exist and `0000_baseline` must be
recorded rather than run:

```bash
pnpm db:baseline --dry-run   # lists any missing table, column, index, constraint or type mismatch
pnpm db:baseline             # records 0000_baseline as applied
pnpm db:migrate              # "Applied 0 migration(s)" confirms the switch
```

The baseline step only writes one row to `drizzle.__drizzle_migrations`; it never changes app
tables.

### Bringing an older database up to date

Do this switch while `0000_baseline` is the only migration in `migrations/meta/_journal.json`
(`db:baseline` refuses otherwise; check out the last commit with only `0000` if needed).
`db:baseline` records only `0000`, so if `main` already has later migrations, a push would
apply their changes too and the next `db:migrate` would try to run them again.

If the dry run reports drift, the database is behind `main`'s schema (for example it predates the
invitation or OAuth tables). Reconcile it once, before the baseline, with a reviewed push from an
up-to-date `main`:

```bash
git checkout main && git pull       # never push from a branch: it drops what main added
pnpm drizzle-kit push --strict --verbose   # prints the SQL and asks before running it
pnpm db:baseline --dry-run          # must now report no drift
pnpm db:baseline
```

Read the printed SQL before you accept it: it should only add the missing tables, columns,
indexes and constraints. If it wants to drop or rename anything, stop and write that change
as a migration instead. This is the only time `push` touches production; after the baseline
every change goes through `db:generate` and `db:migrate`.

`pnpm db:migrate` runs all pending migrations and their journal rows in one transaction (over
Neon's WebSocket driver), so a failed migration leaves the database as it was.

## Tests

SQL is tested against PGlite (Postgres compiled to WebAssembly, with `pgvector`) inside Vitest,
so queries, constraints and migrations run on a real Postgres without a server. See
`src/lib/__tests__/db-migrations.test.ts`, `progress-sql.test.ts` and `profile-media-sql.test.ts`.
