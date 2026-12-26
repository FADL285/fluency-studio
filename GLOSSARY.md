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
- **Level**: the learner's one CEFR level, the average of their skills. It is a guess until
  they pick one or take a test in the app. Decided in `src/lib/levels.ts`.
- **New-card order**: which never-rated cards start today. Course words first, with equal
  shares for each course, then other words by level. Decided in
  `src/lib/fsrs/new-card-order.ts`.
