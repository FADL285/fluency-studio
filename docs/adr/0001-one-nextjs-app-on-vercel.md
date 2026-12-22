# 0001. One Next.js app on Vercel, no separate backend

- Status: Accepted
- Date: 2026-12

## Context

Fluency Studio is built and run by one person, used by them and a few invited
friends, on free tiers. It needs a mobile web UI that installs as a PWA, a JSON
API for its own screens, a REST capture endpoint and an MCP server for outside
AI apps.

## Decision

Everything is one Next.js App Router app, deployed to Vercel. Pages and API
routes live side by side in `src/app`, and shared logic lives in `src/lib`.
`src/proxy.ts` (Next 16's replacement for middleware) runs before every request.

## Alternatives considered

- **A separate API service** (for example Hono or NestJS). Clearer boundary, but
  two deploys, two sets of env vars, and CORS, for no gain at this size.
- **Server Actions for all writes.** Fine for forms, but the REST capture API,
  the MCP server and the offline sync replay all need plain HTTP endpoints, so
  API routes are used throughout for one pattern.

## Consequences

- One repo, one deploy, one type system from database row to component.
- Preview deployments for every pull request come free with Vercel.
- API routes run as serverless functions, so long work must finish within the
  function time limit, and nothing can run in the background after a response.
- The boundary between server and client code must be kept by convention and
  lint, not by a network hop. See [0007](0007-layered-code-enforced-by-lint.md).
