# 0004. Gemini behind one helper, with cache, fallbacks and a daily limit

- Status: Accepted
- Date: 2026-12

## Context

The app uses Gemini for word lookups, lesson extraction, grading, chat and live
speaking, all on Google AI Studio's free tier. That tier limits requests per day
per model (as low as 20 a day on the main model), and one busy learner could
use the whole project's allowance. The app must still be useful when Gemini is
unavailable.

## Decision

- Features ask through `askAi` (`lib/ai/ask.ts`). It takes the task, the prompt
  and the shape of a usable answer, and returns that answer or the reason there
  is none (off, daily limit, error). Caching, the retry, parsing and validation
  live there, so no feature can cache its own fallback.
- Every text call goes through `generateForTask` (`lib/ai/generate.ts`), which
  sets each task's thinking level (thinking tokens are billed) and logs one
  `[ai-usage]` line, without content, for each successful response. Calls that
  Gemini rejects are not logged, so these lines are not a full request count.
- Answers that may be asked for again are cached in `ai_cache` by a hash of the
  task and everything the model is sent.
- `ai_cache` holds only answers that can be asked for again, so it can be emptied
  at any time. Anything that belongs to the learner, such as an attempt's model
  answer or the mastery of a sound, is a column on its own row.
- When the main model is out of quota, overloaded, too slow or gives an unusable
  answer, the call is retried once on a cheaper fallback model (Flash-Lite).
- Each learner may make `AI_DAILY_REQUEST_LIMIT` requests per Cairo day
  (default 50). One conditional upsert in `ai_usage_daily` both checks and
  counts, so parallel requests cannot pass the limit. The owner has no limit.
- Most features have a deterministic fallback (the saved meaning from the
  vault, rule-based scoring, templates) for when AI is off, out of quota or over
  the learner's limit. Lesson import has none: it answers 503 without a key and
  429 over the limit. A new word gets no made-up explanation: it is saved with an
  empty meaning and an hourly job asks the AI again.
- A fallback never invents what the learner said or scored. A recording or
  certificate that nobody read is refused (429 or 503) and nothing is saved.
  Only Local Demo Mode shows sample content.

See [Request flows](../flows.md#asking-the-ai) for the full path.

## Alternatives considered

- **A paid Gemini tier.** Removes the daily cap, but costs money for a personal
  project. The owner chose to stay on the free tier.
- **An in-memory or Redis rate limiter.** Serverless instances do not share
  memory, and Redis would be another service. Postgres is already there.
- **Another model provider.** Gemini's free tier, Egyptian Arabic quality and
  Live API fit the product.

## Consequences

- Adding a new AI feature means adding a task to `generate.ts`, a shape, and a
  fallback or a refusal.
- A changed prompt starts with an empty cache for that task.
- Chat, speaking turns and certificate import are personal, so they are not
  cached and always count toward the limit.
- Live Voice sessions and embeddings are not counted by the daily limit.
