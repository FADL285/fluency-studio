-- The shadowing screen saved some sounds under a second name, so one sound had two rows.
-- Give each sound its one name and merge the rows. Names match lib/speaking/weak-sounds.ts.
LOCK TABLE "pronunciation_weaknesses" IN SHARE ROW EXCLUSIVE MODE;--> statement-breakpoint
CREATE TEMPORARY TABLE "weak_sound_names" ON COMMIT DROP AS
SELECT "pw"."id", "names"."name",
  -- Keep the row that already has the right name, unless it is an untouched starter: its mastery
  -- comes from real drills. The other rows' practice date was set by errors as well as drills, so
  -- the kept row keeps its own date.
  row_number() OVER w AS "rn", sum("pw"."error_count") OVER w AS "total_errors"
FROM "pronunciation_weaknesses" AS "pw"
JOIN (VALUES
  ('/θ/ vs /s/', '/θ/ vs /s/'), ('/θ/ vs /s/ (voiceless th)', '/θ/ vs /s/'),
  ('/ð/ vs /z/', '/ð/ vs /z/'), ('/ð/ vs /z/ (voiced th)', '/ð/ vs /z/'),
  ('/p/ vs /b/', '/p/ vs /b/'), ('/p/ vs /b/ aspiration', '/p/ vs /b/'),
  ('schwa /ə/', 'Schwa /ə/'), ('schwa /ə/ reduction', 'Schwa /ə/'),
  ('-ed ending', '-ed ending'), ('-ed ending (/ɪd/)', '-ed ending'),
  ('-ed ending (/t/)', '-ed ending'), ('-ed ending (/d/)', '-ed ending')
) AS "names" ("old_key", "name") ON "pw"."pattern_key" = "names"."old_key"
WINDOW w AS (PARTITION BY "pw"."user_id", "names"."name"
  ORDER BY ("pw"."pattern_key" = lower("names"."name") AND "pw"."updated_at" > "pw"."created_at") DESC, "pw"."last_practiced_at" DESC NULLS LAST,
    "pw"."error_count" DESC, "pw"."created_at", "pw"."id"
  ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING);--> statement-breakpoint
DELETE FROM "pronunciation_weaknesses" AS "pw"
USING "weak_sound_names" AS "n" WHERE "pw"."id" = "n"."id" AND "n"."rn" > 1;--> statement-breakpoint
UPDATE "pronunciation_weaknesses" AS "pw"
SET "phoneme_or_pattern" = "n"."name", "error_count" = "n"."total_errors",
  -- At least 1 ms after created_at, so the app never takes the row for an untouched starter sound.
  "updated_at" = greatest(now(), "pw"."created_at" + interval '1 millisecond')
FROM "weak_sound_names" AS "n"
WHERE "pw"."id" = "n"."id" AND "n"."rn" = 1
  AND ("pw"."phoneme_or_pattern" <> "n"."name" OR "pw"."error_count" <> "n"."total_errors");
