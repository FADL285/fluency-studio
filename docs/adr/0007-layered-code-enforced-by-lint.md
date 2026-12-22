# 0007. Four code layers, enforced in lint

- Status: Accepted
- Date: 2026-12

## Context

In one Next.js app, nothing stops a screen from importing database code or a
helper from importing a screen, and a client import of server code ships it to
the browser. Without rules, imports drift in every direction as the app grows.

## Decision

- `src/` has four layers: `app` (routes) over `features` (screens) over
  `components` (shared UI) over `lib` (domain, data, AI, auth). A layer imports
  only from layers below it.
- `dependency-cruiser` checks these rules, and the absence of import cycles, in
  `pnpm lint`, which CI runs on every pull request.
- Every module that touches the database, a secret or Gemini starts with
  `import "server-only"`, so the build fails if a client component reaches it.

See [Architecture](../architecture.md#enforced-rules) for the full rule list.

## Alternatives considered

- **A monorepo with packages per layer.** Stronger walls, but a lot of setup for
  one app.
- **Code review alone.** Rules that are not checked drift.

## Consequences

- A wrong import fails CI with a message naming the rule.
- Scripts and tests run outside Next, so they treat `server-only` as an empty
  module (`--conditions=react-server` and a Vitest alias).
