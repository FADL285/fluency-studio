ALTER TABLE "ielts_attempts" ADD COLUMN "model_answer" text;--> statement-breakpoint
ALTER TABLE "ielts_attempts" ADD COLUMN "line_by_line_fixes" jsonb;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD COLUMN "key_takeaways" jsonb;--> statement-breakpoint
ALTER TABLE "media_items" ADD COLUMN "audio_url" text;--> statement-breakpoint
ALTER TABLE "media_items" ADD COLUMN "accent" text;--> statement-breakpoint
ALTER TABLE "media_items" ADD COLUMN "creator_name" text;--> statement-breakpoint
ALTER TABLE "media_items" ADD COLUMN "comprehension_check" jsonb;--> statement-breakpoint
ALTER TABLE "pronunciation_weaknesses" ADD COLUMN "label" text;--> statement-breakpoint
ALTER TABLE "pronunciation_weaknesses" ADD COLUMN "mastery_score" integer;--> statement-breakpoint
-- These details used to live only in ai_cache, under a hash of the row's id (buildAiCacheKey).
-- Copy them over. The cache rows stay, so the previous version of the app keeps working.
CREATE FUNCTION pg_temp.cached_details("task" text, "input" text) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN jsonb_typeof("response") = 'object' THEN "response" END FROM "ai_cache"
  WHERE "cache_key" = encode(sha256(convert_to(
    '{"task":"' || $1 || '","input":' || to_json(lower($2))::text || ',"params":{}}', 'UTF8')), 'hex')
$$;--> statement-breakpoint
UPDATE "ielts_attempts" AS "t" SET
  "model_answer" = "d"."details" ->> 'modelAnswer',
  "line_by_line_fixes" = nullif("d"."details" -> 'lineByLineFixes', 'null')
FROM (SELECT "id", pg_temp.cached_details('ielts_attempt_meta', "id") AS "details" FROM "ielts_attempts") AS "d"
WHERE "d"."id" = "t"."id" AND "d"."details" IS NOT NULL;--> statement-breakpoint
UPDATE "journal_entries" AS "t" SET "key_takeaways" = nullif("d"."details" -> 'keyTakeaways', 'null')
FROM (SELECT "id", pg_temp.cached_details('journal_meta', "id") AS "details" FROM "journal_entries") AS "d"
WHERE "d"."id" = "t"."id" AND "d"."details" IS NOT NULL;--> statement-breakpoint
UPDATE "media_items" AS "t" SET
  "audio_url" = "d"."details" ->> 'audioUrl', "accent" = "d"."details" ->> 'accent',
  "creator_name" = "d"."details" ->> 'creatorName',
  "comprehension_check" = nullif("d"."details" -> 'comprehensionCheck', 'null')
FROM (SELECT "id", pg_temp.cached_details('media_meta', "id") AS "details" FROM "media_items") AS "d"
WHERE "d"."id" = "t"."id" AND "d"."details" IS NOT NULL;--> statement-breakpoint
-- updated_at stays as it is: the app tells an untouched starter sound by it.
UPDATE "pronunciation_weaknesses" AS "t" SET
  "label" = "d"."details" ->> 'label',
  "mastery_score" = round(("d"."details" ->> 'masteryScore')::numeric)::integer
FROM (SELECT "id", pg_temp.cached_details('weak_sound_meta', "user_id" || '::' || "id") AS "details"
  FROM "pronunciation_weaknesses") AS "d"
WHERE "d"."id" = "t"."id" AND "d"."details" IS NOT NULL;--> statement-breakpoint
DROP FUNCTION pg_temp.cached_details(text, text);
