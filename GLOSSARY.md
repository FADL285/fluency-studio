# Glossary

Words that mean one exact thing in this app, and the module that decides it.

- **Struggling word**: a saved word the learner looked up again or forgot in a review.
  A logged mistake is not one, and neither is a word that is only due.
  Decided in `src/lib/fsrs/struggling-words.ts`.
- **Weak sound**: a sound the learner got wrong while the AI was listening.
  A starter drill without errors is not one yet.
  Decided in `src/lib/speaking/weak-sounds.ts`.
- **Due card**: a flashcard whose next review time has passed. One word can have up to
  three cards, each with its own schedule. See `src/lib/fsrs/siblings.ts`.
- **Lesson of a new card**: the screen that teaches a word or rule before the first
  question about it. It is not a review: only the answer that follows is recorded. Decided
  in `src/lib/fsrs/teach-first.ts`.
- **Lesson quiz**: up to eight questions on one lesson after its cards were met in Review.
  It is not a review: a missed item only pulls its card closer. Built in
  `src/lib/courses/quiz.ts`, saved in `src/lib/courses/quiz-store.ts`.
- **Exam**: a test the learner took elsewhere, kept with its questions and answers. EF SET,
  IELTS and placement results are level tests, not exams. Decided in `src/lib/exams/store.ts`.
- **Retake**: an exam's questions answered again, compared with the first time. It counts as
  speaking practice. Compared in `src/lib/exams/ai.ts` and `src/lib/exams/compare.ts`.
- **Second round**: the second conversation of a study day that has a lesson. It returns to
  the first one, so the learner says it again with the corrections. Decided in
  `src/lib/speaking/practice-plan.ts`; Today's count is in `src/lib/daily-plan/next-step.ts`.
- **Level**: the learner's one CEFR level, as picked in Settings or found by the last
  test in the app. Unknown until then. Decided in `src/lib/levels.ts`.
- **New-card order**: which never-rated cards start today. Course words first, with equal
  shares for each course, then other words by level. Decided in
  `src/lib/fsrs/new-card-order.ts`.
- **Playback source**: what a media lesson is heard from: its video, its episode, or the
  device voice reading the lines. Only one at a time. Decided in `src/lib/media/playback.ts`,
  played by `src/features/media/use-media-player.ts`.
- **Drill**: a media lesson whose lines are ours, read by the device voice, even when a video on
  the same topic sits beside it. Decided by `mediaKind` in `src/lib/media/playback.ts`.
