# 0009. Daily reminders by Web Push, scheduled from GitHub Actions

- Status: Superseded by [0010](0010-reminders-on-vercel-schedules.md) for what
  calls the endpoint. The rest still applies.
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
  A later run the same local day retries a claim that never finished; a claim
  left unfinished by the last run of the learner's day is not retried the next
  day. Each learner gets at most one reminder a day.
- The hour and the day are read in the learner's own time zone. The browser
  sends its IANA zone when the reminder is turned on or its hour changes; the
  server keeps it in `study_reminders.time_zone` only if both the runtime and
  Postgres know it, so one bad value can't fail the sweep. Without one, Cairo
  is used. The sweep works out each learner's local hour and date in SQL.
  A claim keeps the day it was taken for until it is finished or released, even
  if the learner changes zone meanwhile. A day finished in the old zone is
  dropped on a zone change, and the real delivery time (checked in the new zone)
  stops a second reminder on the same local day.

## Alternatives considered

- **Vercel cron.** Once a day on the free plan.
- **A queue service (QStash, Inngest).** Works, but adds an account and a
  dependency for one hourly call.

## Consequences

- Reminders can arrive up to an hour after the chosen time.
- A learner who travels gets reminders in the zone of the device that last
  turned the reminder on or changed its hour. The streak and the progress page
  still count days in Cairo time.
- Push delivery depends on the browser's push service and can only be tested
  on a real device.
