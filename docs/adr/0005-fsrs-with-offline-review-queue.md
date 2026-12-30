# 0005. FSRS scheduling with an offline review queue

- Status: Superseded in part by [0011](0011-study-time-from-saved-activity.md) (what streaks and minutes are counted from)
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
  sent, queues it there (`lib/fsrs/offline-db.ts`). It sends the queue to
  `/api/fsrs/sync` before it loads cards, on the browser's `online` event, and
  after a server error with a retry that waits longer each time (30 seconds up to
  5 minutes).
- The rules of a session live in `features/flashcards/review-session.ts`, which
  holds no React. Only opening the player or asking for more cards starts a
  session over. A sync or a word saved meanwhile refreshes the queue around the
  card on screen.
- Every review is recorded by one module, `lib/fsrs/review-card.ts`, whether it
  was made online, offline or by an assistant over MCP. It skips a review whose
  exact timestamp `review_logs` already has, so replaying the same queued review
  twice is safe. A rating that carries its own time and loses the race for its
  card to a different rating is applied to the card as it is then. One without
  a time cannot be told from a repeat of the rating that won, so it counts as one.
- The sync route sorts reviews by time and records them one by one. One that
  fails stays queued with the later reviews of its card, and other cards carry
  on. The client clears the reviews the server
  saved, and those whose card was deleted. The answer names the account, so a
  second tab signed in as someone else can't make this one drop its reviews.
- The player picks one rating time per review and sends it online too. If the
  server saved an online review but its answer was lost, the queued copy has the
  same time, so sync skips it, and a retried online request gets the saved card
  back instead of a second rating. The device's time is kept as the review's
  time, but a time ahead of the server is not used for scheduling.
  The card update only applies when the card's `reps` is still what the server
  read, and the log row is written from that update in the same statement, so two
  racing requests for one rating save it once.
- The service worker (`public/sw.js`) saves each app page the browser loads in
  full, network first, so the app still opens offline and the review player can work
  from its IndexedDB copy. A page reached through a link inside the app is saved by
  the app shell on its first visit, because the worker never sees its HTML. A page with no saved copy gets a short offline notice. The
  saved pages are kept per account and served only for the account the app has
  confirmed as signed in. A page is saved only if its own HTML names that account,
  because another tab may have changed the session. They are deleted with the rest of the device's study
  data on sign-out or a 401, and when the sign-in page is opened.
- New cards per day and session length are capped per learner
  (`review_settings`).

## Alternatives considered

- **SM-2 (Anki's classic algorithm).** Simpler, but FSRS needs fewer reviews for
  the same retention.
- **Service-worker background sync.** Not available in Safari, so the queue
  lives in the page, which syncs it whenever the player is open.

## Consequences

- Reviews done offline are scheduled by the server when they sync, so the next
  due date appears only after reconnecting.
- Streaks and minutes are derived from `review_logs` rather than stored
  counters, so they cannot drift.
- Only pages the learner has already opened on that device are available offline.
- The first visit to a page through a link costs one extra request for its HTML.
