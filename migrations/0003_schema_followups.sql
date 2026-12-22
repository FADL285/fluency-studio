ALTER TABLE "pronunciation_weaknesses" ADD COLUMN "pattern_key" text GENERATED ALWAYS AS (lower(btrim(phoneme_or_pattern))) STORED NOT NULL;--> statement-breakpoint
ALTER TABLE "speaking_sessions" ADD COLUMN "persona_id" text;--> statement-breakpoint
-- Before the unique indexes: merge rows that would break them.
-- Weak sounds saved twice for the same learner: keep the row with the most errors (then the
-- oldest), give it the summed error count and the latest practice time, drop the others.
WITH "ranked" AS (
  SELECT "id",
    row_number() OVER w AS "rn",
    sum("error_count") OVER w AS "total_errors",
    max("last_practiced_at") OVER w AS "last_practiced",
    count(*) OVER w AS "copies"
  FROM "pronunciation_weaknesses"
  WINDOW w AS (PARTITION BY "user_id", "pattern_key" ORDER BY "error_count" DESC, "created_at", "id"
    ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)
)
UPDATE "pronunciation_weaknesses" AS "pw"
SET "error_count" = "ranked"."total_errors", "last_practiced_at" = "ranked"."last_practiced"
FROM "ranked"
WHERE "pw"."id" = "ranked"."id" AND "ranked"."rn" = 1 AND "ranked"."copies" > 1;--> statement-breakpoint
DELETE FROM "pronunciation_weaknesses" AS "pw"
USING (
  SELECT "id", row_number() OVER (PARTITION BY "user_id", "pattern_key" ORDER BY "error_count" DESC, "created_at", "id") AS "rn"
  FROM "pronunciation_weaknesses"
) AS "ranked"
WHERE "pw"."id" = "ranked"."id" AND "ranked"."rn" > 1;--> statement-breakpoint
-- More than one coach conversation for a learner: keep the most recently used one, move the
-- other conversations' messages into it, delete them. Their welcome message is dropped: it is
-- the first message of every coach conversation (older ones used a random id after a reset).
DELETE FROM "assistant_messages" AS "am"
USING (SELECT "id" AS "old_id", first_value("id") OVER (PARTITION BY "user_id" ORDER BY "updated_at" DESC, "id") AS "keep_id"
  FROM "assistant_threads" WHERE "context_type" = 'rag_coach') AS "m"
WHERE "am"."thread_id" = "m"."old_id" AND "m"."old_id" <> "m"."keep_id" AND "am"."role" = 'assistant'
  AND ("am"."id" LIKE 'welcome-%' OR "am"."created_at" = (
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
