import "server-only";
import { and, count, eq, gte, ne, sql } from "drizzle-orm";
import type { AppDatabase } from "@/lib/db";
import { schema } from "@/lib/db";
import { SHADOWING_MODE } from "@/lib/speaking/types";
import { STUDY_TIME_ZONE, studyDayKey } from "./study-day";

export { STUDY_TIME_ZONE, studyDayKey };

/** Reviews without a recorded duration count as this long. */
const DEFAULT_REVIEW_MS = 20_000;
/** One review never counts for more than this, so an idle open card can't inflate minutes. */
const MAX_REVIEW_MS = 120_000;

/** One conversation never counts for more than this, however long the page stayed open. */
const MAX_SPEAKING_MS = 30 * 60_000;
/** A journal entry stores no duration: it is a one-minute sprint. */
const JOURNAL_ENTRY_MS = 60_000;

/** Days of review history read per query while walking back through a streak. */
const STREAK_PAGE_DAYS = 400;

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

/** A time as the database stores it: UTC in a column without a zone. */
export function utc(date: Date) {
  return sql`${date.toISOString()}::timestamp`;
}

/** Converts summed review time to whole minutes. */
export function reviewMsToMinutes(totalMs: number): number {
  return Math.round(Math.max(0, totalMs) / 60_000);
}

/**
 * Everything the learner did, as rows of `at`, `ms` and `kind`: card reviews ('review'),
 * conversations, shadowing, journal entries and exam retakes ('speaking'), and lessons heard in Media ('listening').
 */
export function studyEvents(userId: string) {
  const { reviewLogs: r, speakingSessions: s, journalEntries: j, listeningSessions: l, lessonQuizzes: q, examRetakes: e } = schema;
  return sql`(
    select ${r.reviewedAt} as at, least(coalesce(${r.durationMs}, ${DEFAULT_REVIEW_MS}::integer), ${MAX_REVIEW_MS}::integer) as ms, 'review' as kind
      from ${r} where ${r.userId} = ${userId}
    union all
    select ${s.createdAt}, least(${s.durationSec} * 1000, ${MAX_SPEAKING_MS}::integer), 'speaking' from ${s} where ${s.userId} = ${userId}
    union all
    select ${j.createdAt}, ${JOURNAL_ENTRY_MS}::integer, 'speaking' from ${j} where ${j.userId} = ${userId}
    union all
    select ${l.createdAt}, ${l.durationSec} * 1000, 'listening' from ${l} where ${l.userId} = ${userId}
    union all
    select ${q.createdAt}, ${q.durationSec} * 1000, 'quiz' from ${q} where ${q.userId} = ${userId}
    union all
    select ${e.createdAt}, ${e.durationSec} * 1000, 'speaking' from ${e} where ${e.userId} = ${userId}
  ) as study_events`;
}

/** What the learner finished since `since`. Conversations, journal entries and exam retakes count as talks. */
export async function countTalksSince(
  db: AppDatabase,
  userId: string,
  since: Date,
): Promise<{ talks: number; conversations: number }> {
  const { speakingSessions, journalEntries, examRetakes } = schema;
  const [[sessions], [entries], [retakes]] = await Promise.all([
    db
      .select({ total: count() })
      .from(speakingSessions)
      .where(
        and(
          eq(speakingSessions.userId, userId),
          gte(speakingSessions.createdAt, since),
          ne(speakingSessions.mode, SHADOWING_MODE),
        ),
      ),
    db
      .select({ total: count() })
      .from(journalEntries)
      .where(and(eq(journalEntries.userId, userId), gte(journalEntries.createdAt, since))),
    db
      .select({ total: count() })
      .from(examRetakes)
      .where(and(eq(examRetakes.userId, userId), gte(examRetakes.createdAt, since))),
  ]);
  const conversations = Number(sessions.total);
  return { talks: conversations + Number(entries.total) + Number(retakes.total), conversations };
}

export interface StudyActivity {
  streakCount: number;
  /** Whether today already counts toward the streak. */
  studiedToday: boolean;
  weeklyMinutes: number;
}

/**
 * Derives the streak and the last 7 days' minutes from what the learner actually did
 * (see studyEvents).
 */
export async function getStudyActivity(
  db: AppDatabase,
  userId: string,
  now = new Date(),
): Promise<StudyActivity> {
  const weekStart = new Date(now.getTime() - 7 * 86_400_000);
  const [{ streakCount, studiedToday }, minuteRows] = await Promise.all([
    getStreak(db, userId, now),
    db
      .select({ totalMs: sql<number>`coalesce(sum(ms), 0)` })
      .from(studyEvents(userId))
      // Offline sync keeps client timestamps; ignore any ahead of the server clock.
      .where(sql`at >= ${utc(weekStart)} and at <= ${utc(now)}`),
  ]);

  return {
    streakCount,
    studiedToday,
    weeklyMinutes: reviewMsToMinutes(Number(minuteRows[0]?.totalMs ?? 0)),
  };
}

/**
 * Reads study days one page at a time, going further back only while the streak
 * still reaches the oldest fully loaded day, so long streaks are never cut short.
 */
async function getStreak(
  db: AppDatabase,
  userId: string,
  now: Date,
): Promise<Pick<StudyActivity, "streakCount" | "studiedToday">> {
  const localDay = sql<string>`to_char(at at time zone 'UTC' at time zone ${STUDY_TIME_ZONE}, 'YYYY-MM-DD')`;
  const todayKey = studyDayKey(now);
  const days = new Set<string>();
  let windowEnd = now;

  // Ends on its own: a page that loads no study days always leaves the gap inside it.
  for (;;) {
    const windowStart = new Date(windowEnd.getTime() - STREAK_PAGE_DAYS * 86_400_000);
    const rows = await db
      .selectDistinct({ day: localDay })
      .from(studyEvents(userId))
      .where(
        // First page includes a review stamped exactly now; later pages stay half-open.
        windowEnd === now
          ? sql`at >= ${utc(windowStart)} and at <= ${utc(windowEnd)}`
          : sql`at >= ${utc(windowStart)} and at < ${utc(windowEnd)}`,
      );
    for (const row of rows) days.add(row.day);

    const { streak, breakKey } = walkStreak(days, todayKey);
    // The window's first day is only partly loaded; stop once the gap is in a full day.
    if (breakKey > studyDayKey(windowStart)) {
      return { streakCount: streak, studiedToday: days.has(todayKey) };
    }
    windowEnd = windowStart;
  }
}
