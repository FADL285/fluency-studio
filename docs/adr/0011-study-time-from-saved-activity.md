# 0011. The goal, streak and minutes count every kind of study

- Status: Accepted. Supersedes one point of
  [0005](0005-fsrs-with-offline-review-queue.md): `review_logs` is no longer the only
  source for streaks and minutes.
- Date: 2026-12

## Context

The daily goal, the streak and the study minutes were derived from `review_logs`
alone. A day spent speaking or listening counted as a day off, which pushed the
learner to rate more cards instead of using the words.

## Decision

- One query, `studyEvents` in `lib/daily-plan/activity.ts`, joins what the learner
  did into rows of time, duration and kind: card reviews (`review_logs`),
  conversations (`speaking_sessions`), journal entries (`journal_entries`), Media
  listening (`listening_sessions`), lesson quizzes (`lesson_quizzes`) and exam
  retakes (`exam_retakes`, counted as speaking). The
  goal, the streak, the progress page and `get_today_plan` all read it.
- One review, conversation or quiz has a cap, so a page left open cannot inflate
  the minutes.
- Listening is measured while a lesson is heard (audio, video or the reading voice), and only that time is
  stored. A quiz is stored as a result and a duration, not as FSRS reviews.

## Alternatives considered

- **A stored counter per day.** Cheaper to read, but it can drift from what
  really happened, and a repeated request could count twice.
- **One generic activity table.** One place to read, but conversations, journal
  entries and reviews already have their own rows, which would be saved twice.

## Consequences

- Totals still cannot drift, because they come from the saved rows.
- A new kind of study needs one more branch in `studyEvents`.
- The query reads all six tables, so a deploy that adds one must come after its
  migration (see [Database](../database.md)).
