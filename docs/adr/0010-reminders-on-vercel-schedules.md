# 0010. Hourly jobs on Vercel Schedules, with GitHub Actions as a backup

- Status: Accepted
- Date: 2026-12

## Context

[0009](0009-reminders-from-github-actions.md) called the reminder endpoint from
an hourly GitHub Actions workflow, because Vercel cron jobs run only once a day
on the free plan. GitHub often skips or delays scheduled runs, so reminders came
late or not at all. Vercel Schedules, which replaces cron jobs, can run hourly
on that plan.

## Decision

- `vercel.json` declares two hourly schedules: `GET /api/cron/reminders` and
  `GET /api/cron/pending-words`, which explains words saved while the AI did not
  answer.
- Both routes check the shared `CRON_SECRET`, as before.
- The GitHub Actions workflow stays as a backup for reminders. Both callers can
  run in the same hour, because the claim described in 0009 lets only one of
  them send a learner's reminder.

## Alternatives considered

- **Keep GitHub Actions alone.** No change, but its scheduled runs are not
  dependable enough for a daily reminder.
- **Remove the workflow.** One caller is simpler, but the backup costs nothing
  and covers a missed Vercel run.

## Consequences

- A run starts within 15 minutes of its scheduled time on the free plan.
- `CRON_SECRET` must be the same in Vercel Production and in the GitHub Actions
  secrets.
- The pending-words job has no backup caller. A missed run is picked up an hour
  later.
