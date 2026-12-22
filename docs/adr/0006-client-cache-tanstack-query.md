# 0006. Client cache with TanStack Query kept in IndexedDB

- Status: Accepted
- Date: 2026-12

## Context

Moving between pages felt slow. Each page fetched its data in `useEffect` with
no cache, the shell and the Today page fetched the daily plan twice, and every
request checked the session against the database. Neon's cold starts made this
worse.

## Decision

- Client data is fetched with **TanStack Query** (`lib/query/`). The cache is
  saved to IndexedDB, keyed by user, so a page paints from the last copy and
  then refreshes.
- Profile and daily plan come from one endpoint, `/api/me`.
- Writes (a review, a capture, an import) invalidate the queries they change.
  Signing out wipes the saved cache, and so does a 401 from any TanStack query
  (the query cache's error handler in `lib/query/query-provider.tsx`). Direct
  `fetch` calls outside TanStack Query, such as the flashcard player's, handle
  their own 401.
- Next's client router keeps dynamic pages for 5 minutes (`staleTimes.dynamic`).
- Better Auth's cookie cache stays **off**: it would let API-key and OAuth
  requests trust a session that had been revoked.

## Alternatives considered

- **SWR.** Similar, but TanStack Query's persister and invalidation fit better.
- **Next's `use cache` for everything.** Good for shared content, but most data
  here is per learner.

## Consequences

- Repeat visits are fast and work on flaky networks.
- A page can show the saved copy for a moment before the refetch replaces it. Server-rendered
  pages that take server props must call `router.refresh()` after writes.
