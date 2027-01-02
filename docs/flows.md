# Request flows

How the main journeys move through the code. Each diagram names the files that
do the work, so you can jump from a box to the code. For the layers these files
belong to, see [Architecture](architecture.md).

## Opening a page

Every page request passes through `src/proxy.ts` before it reaches a route.

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant P as proxy.ts
  participant L as app/layout.tsx
  participant R as Page (app/(app)/…)
  participant Q as TanStack Query
  participant API as /api/me
  participant DB as Postgres

  B->>P: GET /vault
  alt no session cookie
    P-->>B: 307 to /login
  end
  P->>P: new nonce, build CSP (lib/security/csp.ts)
  P->>L: request + x-nonce header
  L->>R: render with the session (lib/auth/session.ts)
  R-->>B: HTML, scripts stamped with the nonce
  B->>Q: hydrate, read the IndexedDB cache first
  Q->>API: refetch when stale (profile + daily plan in one call)
  API->>DB: Drizzle queries
  API-->>Q: JSON
  Q-->>B: fresh data, cache written back to IndexedDB
```

The proxy only checks that a session cookie exists. Each REST API route checks
the caller itself with `resolveRequestUser`, which accepts a session or a
personal API key. The MCP endpoint (`/api/mcp`) validates its OAuth access
tokens separately. Client data lives in TanStack
Query (`lib/query/`) and is kept in IndexedDB between visits, keyed by user, so
pages paint from cache and then refresh. Writes such as a review or a capture
invalidate the queries they change. Saved data can be read back before React has
attached to the server's HTML, which was rendered without it, so queries use
`useStudyQuery` (`lib/query/use-study-query.ts`): it stays pending until then.

## Asking the AI

Every Gemini text call goes through the same steps, whatever the feature.

```mermaid
flowchart TD
  start(["Feature calls askAi<br/>(lib/ai/ask.ts)"]) --> demo{"Demo mode or<br/>no GEMINI_API_KEY?"}
  demo -- yes --> none["No answer, with the reason<br/>(off, daily limit, error)"]
  demo -- no --> cache{"Answer in ai_cache?<br/>(lib/ai/cache.ts)"}
  cache -- hit --> done(["Return answer"])
  cache -- miss --> quota{"Learner under today's limit?<br/>(lib/ai/quota.ts)"}
  quota -- "no (AiQuotaExceededError)" --> none
  quota -- yes --> primary["generateForTask on the primary model<br/>(lib/ai/generate.ts)"]
  primary -- "fits the asked shape" --> save["Save to ai_cache"] --> done
  primary -- "429, overloaded, too slow<br/>or unusable answer" --> lite["Retry once on the fallback model<br/>(Flash-Lite)"]
  lite -- ok --> save
  lite -- error --> none
  none --> choice{"Can the feature help<br/>without the AI?"}
  choice -- yes --> fallback(["Its fallback, never cached<br/>(saved meaning, rule-based score, template)"])
  choice -- no --> refuse(["429 or 503, nothing saved"])
```

- `generateForTask` sets each task's thinking level and logs the token use of
  each successful response as one `[ai-usage]` line, without content.
- `askAi` returns an answer that fits the shape the feature asked for, or the
  reason there is none. It never makes one up. The cache key covers everything
  the model is sent, so a changed prompt or recording is a new question.
- Chat, speaking turns and certificate import are personal, so they skip the
  cache.
- A recording or certificate that the AI could not read gets no invented
  content. A voice-only journal entry, a voice-only speaking turn and a
  shadowing recording answer 429 or 503, and the learner can try again. A
  certificate is saved without the AI only if its score is written in the
  notes, link or file name. Local Demo Mode shows sample content instead.
- Lesson import (`/api/import/preview`) has no fallback either. It answers 503 without a Gemini key, demo mode included,
  and asks the learner to add the lesson and paste words by hand; over the
  limit it answers 429.
- Live Voice is separate: the server mints a short-lived token
  (`/api/live/token`) and the browser talks to Gemini directly.

## Reviewing a flashcard

A word or rule that was never rated is taught before it is asked: the player shows
its meaning, sound and examples, and brings it back as a question a few cards
later. Nothing is recorded for the lesson itself. A grammar question shows one of
the rule's sentences, with a blank when the rule's title names the words to choose
between (`lib/grammar/sentence-gap.ts`).

Reviews keep working without a network. The player queues them in IndexedDB and
replays them when the browser is back online.

```mermaid
sequenceDiagram
  autonumber
  participant U as Learner
  participant F as fsrs-player.tsx
  participant I as IndexedDB (lib/fsrs/offline-db.ts)
  participant R as POST /api/fsrs/review
  participant S as POST /api/fsrs/sync
  participant DB as Postgres

  U->>F: rate card (Again / Hard / Good / Easy)
  F->>R: cardId, rating, durationMs, reviewedAt
  alt online
    R->>R: ts-fsrs computes the next due date (lib/fsrs/scheduler.ts)
    R->>DB: update fsrs_cards, insert review_logs
    R-->>F: updated card
  else offline or request failed
    F->>I: enqueue pending review
    F-->>U: "Saved to offline queue"
  end
  Note over F: before loading cards, on the browser's "online" event,<br/>and on a timer after a server error
  F->>I: read pending reviews
  F->>S: replay them, oldest first
  S->>DB: record each one with the same module as an online review
  S-->>F: applied, duplicate, unresolved and failed ids
  F->>I: clear the saved ones and those whose card was deleted
```

The sync route matches each queued review against `review_logs` by card and
exact time, so replaying the same queue twice never counts a review twice. The
player sends the same rating time online and in the queue, so an online review
that was saved but never confirmed is skipped on sync too.

The app itself opens offline: the service worker keeps a copy of every app page
the browser has loaded in full (network first) and serves it when the network is
gone. A tap on a link fetches only the page's data, so the app shell saves the
page itself on its first visit (`lib/offline/page-cache.ts`). A page with no saved
copy gets a short offline notice with a link to Review. Pages are saved per
account, and only for the account the app shell has confirmed as signed in. Each
page's HTML also names the account it was rendered for, and a page that names
another account is never saved and ends the first account's offline access. Signing out, a 401, or opening the sign-in page removes
that mark and the saved pages, so a later offline visit never shows another
session's copy.

## Capturing a word

Words reach the vault from several places. A word that arrives without a meaning
is looked up first; every word is then saved by one module.

```mermaid
flowchart LR
  share["PWA share sheet and Quick Capture<br/>/capture"] --> rest
  rest["POST /api/capture<br/>(session or personal API key)"] --> svc
  mcp["MCP tool save_vocabulary_item<br/>/api/mcp (OAuth)"] --> svc
  reader["Save a word while reading<br/>POST /api/vocab"] -->|no meaning yet| svc
  reader -->|has its meaning| save
  lesson["Lesson import and pasted words<br/>lib/courses/store.ts"] -->|no meaning yet| svc
  lesson -->|has its meaning| save
  svc["captureAndSchedule<br/>AI, or built-in dictionary<br/>(lib/capture/capture-service.ts)"] --> save
  save["saveWord / saveWords<br/>lib/capture/save-words.ts"] --> dedup["mergeOrCreateVocabItem<br/>dedupe by lemma (lib/fsrs/dedup.ts)"]
  dedup --> db[("vocab_items + fsrs_cards<br/>one transaction")]
```

If the learner already has the word, the new context sentence and tags are
merged into the existing item, no second card is made, and its next review moves
closer. A review that lands in another tab during the save keeps its own due
date. A new word is saved under its dictionary form ("mulled over" becomes "mull
over"), and a word saved earlier under either form counts as the same word.

The word and its card are written together, so a failure leaves neither. The
search embedding is added after that; without it the word is saved and
reviewable, only missing from semantic search.

If the AI does not answer, the word is saved with an empty meaning, never with
made-up text, and the app shows that its explanation is not ready yet. Every
hour `GET /api/cron/pending-words` (`lib/capture/pending-explanations.ts`) asks
the AI again for up to 10 such words. It fills only what is missing, skips a
word the learner edited meanwhile, and does not touch the review schedule.

Without the AI the app can't tell that "mulled over" is "mull over", so such a
word keeps the form that was typed until its explanation arrives, and then takes
its dictionary form. If that form was saved in the meantime, the two are joined
(`lib/capture/join-words.ts`): contexts, tags, examples and lessons move to one
word, the card with more reviews stays, and no logged review is lost. Two words
that both have a nuance, mnemonic or meanings of their own stay apart. The join
is one transaction that locks both words and their cards. If either was edited or
reviewed since it was read, nothing is written and the next run tries again. An
offline rating still queued on a device for the removed card is dropped when it
syncs, as for any deleted card.

A word list (a lesson, slang, business phrases, journal takeaways) saves its words
with `SaveWordButton`. It reads which words are saved already, so none is added twice:
saving a word again counts as looking it up again.

## Finishing a lesson with a quiz

A lesson with enough words has a quiz of up to eight questions
(`lib/courses/quiz.ts`), built from its own words, rules and sentences without AI:
choose the word, write it, or put a sentence in order. A missed question comes back
until it is right, but only its first answer counts.

Today asks for one quiz a day, for a lesson whose cards were all met in Review.
An assistant can hold the quiz itself and send the result with `save_lesson_quiz`.
Saving it (`lib/courses/quiz-store.ts`) counts its minutes toward the daily goal and
pulls the cards of missed items closer. It is not a review: right answers don't move
any card. The result's id is made before it is sent, so a repeated save changes nothing,
and an id that already has another result is refused.

## Counting study time

The daily goal, the streak and the minutes on Today and Progress come from one
query over saved rows (`studyEvents` in `lib/daily-plan/activity.ts`): reviews,
conversations, journal entries, exam retakes, Media listening and lesson quizzes. Nothing keeps
a separate counter, so the totals cannot drift. See
[ADR 0011](adr/0011-study-time-from-saved-activity.md).

Listening is the only one measured while it happens. The player counts seconds
only while the audio, video or reading voice plays, and sends each row's running total to
`/api/media/listening` every 15 seconds and when the page is hidden or left. The
server keeps the larger total, so a repeated or late request changes nothing. A
total that couldn't be saved waits on the device, filed under the learner who
listened (`lib/media/listening-outbox.ts`), and is sent when the app opens or is
back online. A row belongs to one Cairo day and starts a new one at midnight. It is
sent as "how long ago it began", so a device with a wrong clock cannot move it to another day.

## Taking an exam again

An exam taken elsewhere is saved once per title and day (`lib/exams/store.ts`), from the
page or by an assistant with `save_exam`. On the page the AI reads the pasted text, PDF
or photo (`/api/exams/read`) and nothing is saved until the learner has checked it. The
exam's mistakes are logged with the other speaking corrections, except those already
there: the same exam may have been saved as a speaking practice before.

A retake asks the same questions one at a time. `/api/exams/[examId]/answer` compares each
answer with the exam's and says for every old mistake whether it is fixed, made again or
did not come up. Without the AI a typed answer still counts, with only what the text itself
shows; a recording is refused. The answers stay in the tab until the retake is saved, and
its id is made before that, so a repeated save changes nothing. The weak points of the last
exam, for two months, are part of the speaking plan.

## Practicing speaking

The learner can practice with the coach on the Speak page or with an assistant
such as ChatGPT or Gemini. Both follow the same plan
(`lib/speaking/practice-plan.ts`): the topic, words and rules of today's
lesson (`lib/courses/current-lesson.ts`), the
words the learner struggles with, and mistakes to stop repeating. Words the
learner said in the last sessions go to the back of the line.

The Speak page has three tabs: Talk, Sounds and Journal. Talk is one conversation:
the learner records, types or starts a live call, then finishes it and gets the
corrections in place of the conversation. The tabs are hidden while a conversation is
under way, because leaving it would lose it. `/speak?persona=swe_interviewer` opens with
that partner and `/speak?tab=sounds` opens on that tab. A conversation that was only
typed is saved with the mode `text`, so it never counts a weak sound. In one that is
partly typed, only the spoken turns can. The sounds of a conversation count once, when it
is first saved as spoken: that is checked inside the transaction that saves it.

With a lesson, Today asks for two conversations: the second one goes back to what
the learner said in the first and gives them a chance to say its corrected
sentences (`secondRound` in the plan). A journal entry counts as one of the two, but
there is no conversation to return to after it. "Keep talking" under a report carries on
the same conversation, so it doesn't start the second one. A third one is a normal conversation again.

An assistant reads the plan with `get_speaking_plan`, holds the conversation
itself, and sends the result with `save_speaking_session`
(`lib/speaking/assistant-session.ts`). The session appears on the Speak page like
any other. Its three most serious corrections become review cards and the rest are
only logged. The session, its corrections, cards and weak sounds are written in one
transaction, and its id comes from its transcript, so a failed call can be repeated
and a repeated call changes nothing.

### Shadowing with an assistant

An assistant can also hold shadowing: it says a line and the learner repeats it. It reads
the lines with `get_shadowing_plan` and sends how each one went with
`save_shadowing_practice` (`lib/speaking/shadowing-practice.ts`).

- Up to eight lines a set: those that went wrong last time, corrected mistakes, example
  sentences of the lesson's words and rules, then Media lines. Lines that came out right go
  to the back. With a `mediaId` the lines are that item's, in order, without
  the ones that already came out right, until all of them did or the learner asks for a line.
- The practice is a `speaking_sessions` row with the mode `shadowing`, and its transcript
  holds one `Clear:` or `Again:` row per line. It counts as speaking minutes and its weak sounds are
  tracked, but it has no level and is not one of the day's two conversations.
- The app never gets the learner's voice from an assistant, so there is no pronunciation
  score. The Shadowing Studio in Media listens to a recording and gives one.

## Tracking weak sounds

`lib/speaking/weak-sounds.ts` is the only place that saves the sounds a learner
gets wrong. It gives each sound one name, whatever the AI called it, so its
errors add up on one row.

- An error is counted only when a recording or a spoken conversation showed it:
  the AI listened to a shadowing recording, or read the transcript of a spoken
  session, or an assistant reported it after a spoken practice. Tips for a sentence nobody read aloud, a typed conversation and the
  rule-based report used when the AI is down add nothing.
- An error lowers the sound's mastery. Only a drill sets its last practice date
  and raises mastery.
- A sound drill (`lib/speaking/sound-check.ts`) is practice, so a wrong word there moves
  mastery and adds no error. For single words the AI is not told what the learner was
  asked to say: it picks the word it heard from each pair, and the app compares. Telling
  pairs apart by ear is a warm-up with the device voice: no AI, nothing saved.
- When the AI can't listen, a drill has no score. The learner says how it went instead.
- In Local Demo Mode the sample report stands in for the AI, so its sounds are
  counted.

## Importing a lesson

Import is two steps, so the learner sees what will be saved before anything is
written.

```mermaid
sequenceDiagram
  autonumber
  participant U as Learner
  participant UI as import-session.tsx
  participant P as POST /api/import/preview
  participant G as Gemini
  participant I as POST /api/import
  participant DB as Postgres

  U->>UI: paste text, a link or a file
  UI->>P: source
  P->>P: fetch and clean the page (lib/courses/import.ts)
  P->>G: extract words and grammar (session_extract)
  G-->>P: structured lesson
  P->>DB: mark items the learner already has
  P-->>UI: preview with new / existing per item
  U->>UI: untick items, pick a course
  UI->>I: chosen items
  I->>DB: create (or reuse) the lesson
  I->>DB: link words and grammar the learner already has
  I->>DB: save new words and grammar with their FSRS cards
  I-->>UI: lesson + counts + any failed items
  Note over I,DB: Not one transaction. A failed item is reported, the lesson<br/>and the other items stay, and a retry fills the same lesson.
```

## Daily reminder

```mermaid
sequenceDiagram
  autonumber
  participant VS as Vercel Schedules (hourly)
  participant C as GET /api/cron/reminders
  participant DB as Postgres
  participant WP as Web Push service
  participant D as Learner's device

  VS->>C: Authorization: Bearer CRON_SECRET
  C->>DB: learners whose hour has come in their own time zone
  loop each learner
    C->>DB: claim today's send (10-minute lease)
    C->>WP: push to each saved subscription
    WP->>D: notification
    C->>DB: mark today as sent
  end
  C-->>VS: counts
```

`.github/workflows/daily-reminders.yml` calls the same endpoint every hour as a
backup. The claim below makes the two callers safe together. See
[ADR 0010](adr/0010-reminders-on-vercel-schedules.md).

A claim that never finishes expires after 10 minutes, so a later run the same
local day sends it. One left by the day's last run is dropped, because claims
are per day. A learner gets at most one reminder a day.

## Asking the AI Tutor

`POST /api/assistant` answers with a stream of JSON lines (`TutorEvent` in
`lib/assistant/types.ts`), so the learner sees each step instead of waiting for the whole reply.

1. The question is saved first (`lib/assistant/chats.ts`), under an id the browser made, in a
   chat whose id the browser made too. A failure after this point never loses it.
2. `lib/assistant/learner-context.ts` collects what the app knows about the learner.
   `describeLearner` in `reply.ts` turns it into plain words, and leaves out a level or band that
   was never measured.
3. Gemini writes JSON that starts with the reply text. `readPartialContent` reads the text out of
   the unfinished JSON and passes it on. A model that is silent for 20 seconds hands over to the
   fallback model, and the browser drops what the first one wrote.
4. The finished reply is saved under an id made from the question's id, also when the browser is
   gone (`after()`). **Try again** sends the same question id, so a reply that was ready comes back
   without another AI request.

Each chat is a row in `assistant_threads`, named by its first question. In Local Demo Mode
`demo-reply.ts` answers without the AI.
