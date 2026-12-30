# Architecture decision records

Each record explains one technical choice: the problem, what was chosen, what
else was considered, and what the choice costs. A record is not edited when the
decision changes. A new record replaces it and the old one is marked
"Superseded".

| # | Decision | Status |
| --- | --- | --- |
| [0001](0001-one-nextjs-app-on-vercel.md) | One Next.js app on Vercel, no separate backend | Accepted |
| [0002](0002-neon-postgres-drizzle-migrations.md) | Neon Postgres with Drizzle, changed only by migrations | Accepted |
| [0003](0003-demo-mode-on-pglite.md) | Local Demo Mode on an in-process Postgres (PGlite) | Accepted |
| [0004](0004-gemini-with-fallbacks-cache-and-limits.md) | Gemini behind one helper, with cache, fallbacks and a daily limit | Accepted |
| [0005](0005-fsrs-with-offline-review-queue.md) | FSRS scheduling with an offline review queue | Superseded in part by 0011 |
| [0006](0006-client-cache-tanstack-query.md) | Client cache with TanStack Query kept in IndexedDB | Accepted |
| [0007](0007-layered-code-enforced-by-lint.md) | Four code layers, enforced in lint | Accepted |
| [0008](0008-nonce-content-security-policy.md) | A nonce-based Content-Security-Policy | Accepted |
| [0009](0009-reminders-from-github-actions.md) | Daily reminders by Web Push, scheduled from GitHub Actions | Superseded in part by 0010 |
| [0010](0010-reminders-on-vercel-schedules.md) | Hourly jobs run on Vercel Schedules, with GitHub Actions as a backup | Accepted |
| [0011](0011-study-time-from-saved-activity.md) | The goal, streak and minutes count every kind of study | Accepted |

To add one, copy the shape of an existing record, take the next number, and add
it to this table in the same pull request as the change.
