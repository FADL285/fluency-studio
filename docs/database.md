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
| `pnpm db:baseline` | One-time, for a database created with `db:push`: checks it matches `0000_baseline` (tables, columns, types, NOT NULL) and records that migration as applied. Does nothing on an empty or already migrated database. `--dry-run` only checks |
| `pnpm db:push` | Local throwaway databases only |

## One-time switch for an existing database

Production was created with `db:push`, so its tables already exist and `0000_baseline` must be
recorded rather than run:

```bash
pnpm db:baseline --dry-run   # lists any missing table, column or type mismatch
pnpm db:baseline             # records 0000_baseline as applied
pnpm db:migrate              # "Applied 0 migration(s)" confirms the switch
```

If the dry run reports drift, bring the database up to date with `main`'s schema first, then
run it again. The baseline step only writes one row to `drizzle.__drizzle_migrations`; it never
changes app tables.

## Tests

SQL is tested against PGlite (Postgres compiled to WebAssembly, with `pgvector`) inside Vitest,
so queries, constraints and migrations run on a real Postgres without a server. See
`src/lib/__tests__/db-migrations.test.ts`, `progress-sql.test.ts` and `profile-media-sql.test.ts`.
