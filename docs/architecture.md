# Architecture

Fluency Studio is one Next.js app. Its code under `src/` is split into four
layers. Each layer may import from the layers below it and never from the ones
above it.

```mermaid
flowchart TD
  app["app/<br/>routes, layouts, API handlers"]
  features["features/&lt;module&gt;/<br/>screens and their widgets"]
  components["components/<br/>generic UI, session context"]
  lib["lib/&lt;module&gt;/<br/>domain logic, data access, AI, auth"]
  db[("Postgres (Neon)<br/>via Drizzle")]
  gemini(["Gemini API"])

  app --> features
  app --> components
  app --> lib
  features --> components
  features --> lib
  components --> lib
  lib --> db
  lib --> gemini
```

| Layer | What lives here | Examples |
| --- | --- | --- |
| `src/app` | Next.js routes and API handlers. A handler checks the session, validates input, calls `lib`, and returns JSON. | `app/api/vocab/route.ts`, `app/(app)/_components/app-shell.tsx` |
| `src/features` | One folder per product area. Client screens and the widgets they use. They reach the server through API routes. | `features/flashcards/fsrs-player.tsx`, `features/courses/courses-hub.tsx` |
| `src/components` | UI pieces shared by many features, plus the signed-in session context (`useStudioSession`). | `components/ui/*`, `components/layout/studio-session.tsx` |
| `src/lib` | Everything that is not a screen: stores (database reads and writes), course import, capture, FSRS scheduling, Gemini calls, auth. | `lib/courses/store.ts`, `lib/capture/capture-service.ts`, `lib/fsrs/*` |

## Server-only modules

Every module that touches the database, a secret or Gemini starts with:

```ts
import "server-only";
```

If a client component imports such a module, directly or through another file,
`next build` fails instead of shipping server code or secrets to the browser.

Scripts run outside Next.js, so the `db:*` and `owner:link` scripts start `tsx`
with `--conditions=react-server`, which turns the marker into a no-op. Vitest
aliases `server-only` to the same empty module (`vitest.config.ts`).

## Local Demo Mode

Without `DATABASE_URL`, `getDb()` returns an in-process Postgres instead of Neon
(`lib/db/demo.ts`). It is PGlite (Postgres compiled to WASM) with pgvector, it
applies the same SQL migrations as production, and on first use it is seeded
from `lib/demo/seed-data.ts`. So every store has a single code path, and demo
mode exercises the real queries.

```mermaid
flowchart LR
  store["lib/&lt;module&gt;/store.ts"] --> getDb{"getDb()"}
  getDb -- "DATABASE_URL set" --> neon[("Neon (HTTP)")]
  getDb -- "no DATABASE_URL" --> pglite[("PGlite in-process<br/>migrations + demo seed")]
```

`isDemoMode()` is only for what is meant to differ in a demo:

- Nobody signs in: every request is the demo learner (`lib/auth/session.ts`).
- Gemini is never called, even when `GEMINI_API_KEY` is set (`lib/ai/key.ts`),
  so a public demo cannot spend the owner's key. AI features use their
  deterministic fallbacks.

PGlite loads lazily through Drizzle's pg-proxy driver on the first query
(about 2 seconds, including the seed), and the data resets when the server
restarts.

## Content-Security-Policy

`src/proxy.ts` gives every page request its own nonce and a
Content-Security-Policy built by `lib/security/csp.ts`. Next.js reads the nonce
from the request header and stamps it on its own scripts, and the root layout
passes it to the theme script. Scripts without the nonce, inline event handlers
and plugins do not run, and the app cannot be framed. Images, audio and lesson
embeds may come from any https host, because learners import them from many
sites. Live Voice may connect to Gemini's API host. API routes and `sw.js` get
no page policy (`sw.js` has its own in `next.config.ts`).

Because the nonce changes per request, every page renders dynamically. The
pages were already dynamic because they read the session.

## Daily AI limit

Every Gemini text call goes through `askAi` (`lib/ai/ask.ts`), which calls
`generateForTask` (`lib/ai/generate.ts`), and each call names the learner it is for. Before calling Gemini it claims one request
from that learner's daily budget in `ai_usage_daily` (`lib/ai/quota.ts`). The day
is counted in Cairo time. The default is 50 requests a day, set with
`AI_DAILY_REQUEST_LIMIT` (`0` turns it off). One conditional upsert both checks
and counts, so requests that arrive together cannot pass the limit. Cached
answers never reach Gemini, so they do not count. The owner (`OWNER_EMAIL`) pays
with their own key and has no limit. Embeddings and Live Voice sessions are not
counted. If the app is deployed before `pnpm db:migrate` creates the table, the
limit is skipped with a warning in the logs rather than blocking AI.

Past the limit, a feature behaves as it does when Gemini itself is out of quota:
it uses its built-in fallback, such as the saved meaning from the vault. Lesson
import and anything that needs a recording or certificate read have no fallback,
so they answer 429 with a message to try again after midnight.

## Enforced rules

`pnpm lint` runs ESLint and then [dependency-cruiser](https://github.com/sverweij/dependency-cruiser)
with the rules in `.dependency-cruiser.cjs`. CI runs `pnpm lint` on every pull
request, so a change that breaks a rule fails the build. Run `pnpm deps` to
check only the import rules.

| Rule | Meaning |
| --- | --- |
| `no-circular` | No import cycles (type-only imports are ignored). |
| `lib-stays-at-the-bottom` | `lib` never imports `components`, `features` or `app`. |
| `components-stay-generic` | `components` never imports `features` or `app`. |
| `features-do-not-import-routes` | `features` never imports `app`. |
| `no-db-in-ui` | `components` and `features` never import `lib/db`. |
| `tests-are-not-imported` | Production code never imports from `__tests__`. |
| `not-to-unresolvable` | Every import resolves to a file or package. |
