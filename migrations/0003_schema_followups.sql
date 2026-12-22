ALTER TABLE "pronunciation_weaknesses" ADD COLUMN "pattern_key" text GENERATED ALWAYS AS (lower(btrim(phoneme_or_pattern))) STORED NOT NULL;--> statement-breakpoint
ALTER TABLE "speaking_sessions" ADD COLUMN "persona_id" text;--> statement-breakpoint
-- Before the unique indexes: merge rows that would break them.
-- Block writes from the running app until the merge is committed, so a chat turn or a drill
-- can't change which row or conversation is kept halfway through.
LOCK TABLE "pronunciation_weaknesses", "assistant_threads", "assistant_messages" IN SHARE ROW EXCLUSIVE MODE;--> statement-breakpoint
-- Older builds saved the starter sounds with made-up error counts. The app resets such a row when
-- it is untouched and still holds the starter count; do the same here first, so adding up two
-- copies can't turn made-up counts into a number the app would then keep.
UPDATE "pronunciation_weaknesses" SET "error_count" = 0, "last_practiced_at" = NULL,
  "updated_at" = greatest(now(), "created_at" + interval '1 millisecond')
WHERE "updated_at" = "created_at" AND ("pattern_key", "error_count") IN (VALUES
  ('/θ/ vs /s/', 4), ('/p/ vs /b/', 5), ('schwa /ə/', 3), ('word stress & linking', 3), ('/v/ vs /f/', 3), ('/æ/ vs /e/', 2));--> statement-breakpoint
-- Weak sounds saved twice for the same learner: keep the most recently practised row (its saved
-- mastery belongs to that practice), then the one with the most errors, then the oldest. It gets
-- the summed error count and is marked as written to, so the starter reset above never matches it.
WITH "ranked" AS (
  SELECT "id",
    row_number() OVER w AS "rn",
    sum("error_count") OVER w AS "total_errors",
    max("last_practiced_at") OVER w AS "last_practiced",
    count(*) OVER w AS "copies"
  FROM "pronunciation_weaknesses"
  WINDOW w AS (PARTITION BY "user_id", "pattern_key"
    ORDER BY "last_practiced_at" DESC NULLS LAST, "error_count" DESC, "created_at", "id"
    ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)
)
UPDATE "pronunciation_weaknesses" AS "pw"
SET "error_count" = "ranked"."total_errors", "last_practiced_at" = "ranked"."last_practiced",
  -- At least 1 ms after created_at: the app compares the two in milliseconds.
  "updated_at" = greatest(now(), "pw"."created_at" + interval '1 millisecond')
FROM "ranked"
WHERE "pw"."id" = "ranked"."id" AND "ranked"."rn" = 1 AND "ranked"."copies" > 1;--> statement-breakpoint
DELETE FROM "pronunciation_weaknesses" AS "pw"
USING (
  SELECT "id", row_number() OVER (PARTITION BY "user_id", "pattern_key"
    ORDER BY "last_practiced_at" DESC NULLS LAST, "error_count" DESC, "created_at", "id") AS "rn"
  FROM "pronunciation_weaknesses"
) AS "ranked"
WHERE "pw"."id" = "ranked"."id" AND "ranked"."rn" > 1;--> statement-breakpoint
-- More than one coach conversation for a learner: keep the most recently used one, move the
-- other conversations' messages into it, delete them. Their welcome message is dropped: found by
-- its id, its text, or as the conversation's first message (a reset used to give it a random id).
DELETE FROM "assistant_messages" AS "am"
USING (SELECT "id" AS "old_id", first_value("id") OVER (PARTITION BY "user_id" ORDER BY "updated_at" DESC, "id") AS "keep_id"
  FROM "assistant_threads" WHERE "context_type" = 'rag_coach') AS "m"
WHERE "am"."thread_id" = "m"."old_id" AND "m"."old_id" <> "m"."keep_id" AND "am"."role" = 'assistant'
  AND ("am"."id" LIKE 'welcome-%' OR "am"."id" = 'seed-assistant-welcome'
    OR "am"."content" LIKE 'أهلاً يا بطل! أنا الكوتش الشخصي بتاعك في Fluency Studio.%'
    OR "am"."created_at" = (
      SELECT min("first"."created_at") FROM "assistant_messages" AS "first" WHERE "first"."thread_id" = "am"."thread_id"));--> statement-breakpoint
UPDATE "assistant_messages" AS "am"
SET "thread_id" = "m"."keep_id"
FROM (SELECT "id" AS "old_id", first_value("id") OVER (PARTITION BY "user_id" ORDER BY "updated_at" DESC, "id") AS "keep_id"
  FROM "assistant_threads" WHERE "context_type" = 'rag_coach') AS "m"
WHERE "am"."thread_id" = "m"."old_id" AND "m"."old_id" <> "m"."keep_id";--> statement-breakpoint
DELETE FROM "assistant_threads" AS "t"
USING (SELECT "id" AS "old_id", first_value("id") OVER (PARTITION BY "user_id" ORDER BY "updated_at" DESC, "id") AS "keep_id"
  FROM "assistant_threads" WHERE "context_type" = 'rag_coach') AS "m"
WHERE "t"."id" = "m"."old_id" AND "m"."old_id" <> "m"."keep_id";--> statement-breakpoint
CREATE UNIQUE INDEX "assistant_threads_user_coach_uidx" ON "assistant_threads" USING btree ("user_id") WHERE "assistant_threads"."context_type" = 'rag_coach';--> statement-breakpoint
CREATE UNIQUE INDEX "pronunciation_user_pattern_uidx" ON "pronunciation_weaknesses" USING btree ("user_id","pattern_key");
