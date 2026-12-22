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
