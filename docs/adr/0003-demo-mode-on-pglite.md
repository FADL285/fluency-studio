# 0003. Local Demo Mode on an in-process Postgres (PGlite)

- Status: Accepted
- Date: 2026-12

## Context

Anyone cloning the repo, and any public demo, should be able to run the app with
no database and no API keys. The first demo mode kept a second, in-memory copy
of every store (about 2,000 lines). The copies drifted from the real queries, so
demo mode did not prove the real code worked.

## Decision

Without `DATABASE_URL`, `getDb()` returns **PGlite** (Postgres compiled to WASM,
with pgvector) running inside the server process (`lib/db/demo.ts`). It applies
the same SQL migrations as production and seeds demo data on first use. Every
store has one code path.

Demo mode also means nobody signs in, and Gemini is never called even when
`GEMINI_API_KEY` is set, so a public demo cannot spend the owner's key. AI
features use their deterministic fallbacks, except lesson import, which needs
the AI and asks the visitor to add words by hand.

## Alternatives considered

- **Keep the in-memory stores.** No new dependency, but two implementations of
  every query.
- **Docker Postgres for local runs.** Real Postgres, but not zero setup, and no
  help for a hosted demo.
- **SQLite.** Different SQL dialect and no pgvector, so queries would differ.

## Consequences

- The tests use the same PGlite database, so SQL is tested for real without a
  server.
- The first query takes about 2 seconds while PGlite loads and seeds. Data
  resets when the server restarts.
- PGlite is a server dependency of the app, even though production never loads
  it (it is imported lazily).
