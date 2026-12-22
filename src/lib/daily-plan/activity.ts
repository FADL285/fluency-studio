import "server-only";
import { and, eq, gte, lt, lte, sql } from "drizzle-orm";
import type { AppDatabase } from "@/lib/db";
import { schema } from "@/lib/db";

/** Study days roll over at local midnight for the learner (Cairo). */
export const STUDY_TIME_ZONE = "Africa/Cairo";

/** Reviews without a recorded duration count as this long. */
export const DEFAULT_REVIEW_MS = 20_000;
/** One review never counts for more than this, so an idle open card can't inflate minutes. */
export const MAX_REVIEW_MS = 120_000;

/** Days of review history read per query while walking back through a streak. */
const STREAK_PAGE_DAYS = 400;

/** Returns the YYYY-MM-DD calendar day of `date` in the study time zone. */
export function studyDayKey(date: Date, timeZone = STUDY_TIME_ZONE): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function previousDayKey(dayKey: string): string {
  const date = new Date(`${dayKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/**
 * Counts consecutive study days ending today. A streak stays alive until the day is over,
 * so when there is no review yet today, counting starts from yesterday.
 */
export function computeStreak(dayKeys: Iterable<string>, todayKey: string): number {
  return walkStreak(new Set(dayKeys), todayKey).streak;
}

/** Returns the streak and the first missing day before it. */
function walkStreak(days: ReadonlySet<string>, todayKey: string) {
  let cursor = days.has(todayKey) ? todayKey : previousDayKey(todayKey);
  let streak = 0;
  while (days.has(cursor)) {
    streak += 1;
    cursor = previousDayKey(cursor);
  }
  return { streak, breakKey: cursor };
}

/** Converts summed review time to whole minutes. */
export function reviewMsToMinutes(totalMs: number): number {
  return Math.round(Math.max(0, totalMs) / 60_000);
}

export interface StudyActivity {
  streakCount: number;
  weeklyMinutes: number;
}

/**
 * Derives the streak and the last 7 days' review minutes from `review_logs`,
 * the single source of truth for what the learner actually practiced.
 */
export async function getStudyActivity(
  db: AppDatabase,
  userId: string,
  now = new Date(),
): Promise<StudyActivity> {
  const weekStart = new Date(now.getTime() - 7 * 86_400_000);
  const cappedMs = sql<number>`coalesce(sum(least(coalesce(${schema.reviewLogs.durationMs}, ${DEFAULT_REVIEW_MS}), ${MAX_REVIEW_MS})), 0)`;

  const [streakCount, minuteRows] = await Promise.all([
    getStreak(db, userId, now),
    db
      .select({ totalMs: cappedMs })
      .from(schema.reviewLogs)
      .where(
        and(
          eq(schema.reviewLogs.userId, userId),
          gte(schema.reviewLogs.reviewedAt, weekStart),
          // Offline sync keeps client timestamps; ignore any ahead of the server clock.
          lte(schema.reviewLogs.reviewedAt, now),
        ),
      ),
  ]);

  return {
    streakCount,
    weeklyMinutes: reviewMsToMinutes(Number(minuteRows[0]?.totalMs ?? 0)),
  };
}

/**
 * Reads review days one page at a time, going further back only while the streak
 * still reaches the oldest fully loaded day, so long streaks are never cut short.
 */
async function getStreak(db: AppDatabase, userId: string, now: Date): Promise<number> {
  const localDay = sql<string>`to_char(${schema.reviewLogs.reviewedAt} at time zone 'UTC' at time zone ${STUDY_TIME_ZONE}, 'YYYY-MM-DD')`;
  const todayKey = studyDayKey(now);
  const days = new Set<string>();
  let windowEnd = now;

  // Ends on its own: a page that loads no review days always leaves the gap inside it.
  for (;;) {
    const windowStart = new Date(windowEnd.getTime() - STREAK_PAGE_DAYS * 86_400_000);
    const rows = await db
      .selectDistinct({ day: localDay })
      .from(schema.reviewLogs)
      .where(
        and(
          eq(schema.reviewLogs.userId, userId),
          gte(schema.reviewLogs.reviewedAt, windowStart),
          // First page includes a review stamped exactly now; later pages stay half-open.
          windowEnd === now
            ? lte(schema.reviewLogs.reviewedAt, windowEnd)
            : lt(schema.reviewLogs.reviewedAt, windowEnd),
        ),
      );
    for (const row of rows) days.add(row.day);

    const { streak, breakKey } = walkStreak(days, todayKey);
    // The window's first day is only partly loaded; stop once the gap is in a full day.
    if (breakKey > studyDayKey(windowStart)) return streak;
    windowEnd = windowStart;
  }
}
