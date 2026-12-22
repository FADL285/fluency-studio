# 0005. FSRS scheduling with an offline review queue

- Status: Accepted
- Date: 2026-12

## Context

Flashcard review is the core daily habit, often done on a phone with a weak
connection. The scheduler must be good at spacing reviews, and a lost
connection must never lose a review.

## Decision

- Cards are scheduled with **FSRS** through `ts-fsrs` (`lib/fsrs/scheduler.ts`).
  Every review is stored in `review_logs`, which is also the source for streaks,
  study minutes and the progress page.
- The review player caches due cards in IndexedDB and, when a review cannot be
  sent, queues it there (`lib/fsrs/offline-db.ts`). On the browser's `online`
  event it replays the queue to `/api/fsrs/sync`.
- The sync route sorts reviews by time and skips any whose exact timestamp
  `review_logs` already has, so replaying the same queued review twice is safe.
  The client clears only the reviews the server acknowledged.
- Known gap: an online review that the server saved but whose response was lost
  is queued again with a new client timestamp, so sync can apply that rating a
  second time. Closing it (a client review id sent online and offline) is part
  of the offline work in the portfolio plan.
- New cards per day and session length are capped per learner
  (`review_settings`).

## Alternatives considered

- **SM-2 (Anki's classic algorithm).** Simpler, but FSRS needs fewer reviews for
  the same retention.
- **Service-worker background sync.** Not available in Safari, so the queue
  lives in the page and syncs on the `online` event.

## Consequences

- Reviews done offline are scheduled by the server when they sync, so the next
  due date appears only after reconnecting.
- Streaks and minutes are derived from `review_logs` rather than stored
  counters, so they cannot drift.
- The app shell itself does not yet open offline. That is planned work.
