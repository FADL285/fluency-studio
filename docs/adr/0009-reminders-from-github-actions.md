# 0009. Daily reminders by Web Push, scheduled from GitHub Actions

- Status: Accepted
- Date: 2026-12

## Context

The app should send one reminder a day, at an hour they choose, when they have
cards due. The app is a PWA, so Web Push works without an app store. Vercel's
free plan only runs cron jobs once a day, which cannot hit each learner's hour.

## Decision

- Browsers subscribe with VAPID keys, and subscriptions are stored per device.
- A GitHub Actions workflow calls `GET /api/cron/reminders` every hour with a
  shared `CRON_SECRET`, compared in constant time.
- The sweep finds learners whose hour has come and who have cards due, and
  claims today's send with a conditional update that acts as a 10-minute lease.
  A later run the same Cairo day retries a claim that never finished; a claim
  left unfinished by the last run of the day (23:07) is not retried the next
  day. Each learner gets at most one reminder a day.

## Alternatives considered

- **Vercel cron.** Once a day on the free plan.
- **A queue service (QStash, Inngest).** Works, but adds an account and a
  dependency for one hourly call.

## Consequences

- Reminders can arrive up to an hour after the chosen time.
- Reminder hours are in Cairo time for everyone. Per-learner time zones are
  planned.
- Push delivery depends on the browser's push service and can only be tested
  on a real device.
