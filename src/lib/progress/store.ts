import "server-only";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import type { AuthenticatedUser } from "@/lib/auth/session";
import {
  DEFAULT_REVIEW_MS,
  MAX_REVIEW_MS,
  STUDY_TIME_ZONE,
  computeStreak,
  getStudyActivity,
  studyDayKey,
} from "@/lib/daily-plan/activity";
import { getDb, isDatabaseConfigured, schema, type AppDatabase } from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";
import { countReadyNow } from "@/lib/fsrs/ready-now";
import { listCoursesForUser } from "@/lib/courses/store";
import {
  CARD_STATE,
  FORECAST_DAYS,
  HISTORY_DAYS,
  MATURE_STABILITY_DAYS,
  RETENTION_DAYS,
  buildProgress,
  type CardAggregate,
  type DayAggregate,
  type ProgressInputs,
} from "./compute";
import type { CourseProgress, ProgressResponse } from "./types";

const DAY_MS = 86_400_000;
const DEFAULT_GOAL_MINUTES = 30;

/** Local calendar day of a UTC timestamp column, as YYYY-MM-DD. The zone is a constant. */
function localDay(column: typeof schema.reviewLogs.reviewedAt | typeof schema.fsrsCards.due) {
  return sql<string>`to_char(${column} at time zone 'UTC' at time zone ${sql.raw(`'${STUDY_TIME_ZONE}'`)}, 'YYYY-MM-DD')`;
}

function cappedMs(durationMs: number | null | undefined): number {
  return Math.min(durationMs ?? DEFAULT_REVIEW_MS, MAX_REVIEW_MS);
}

async function loadCourses(userId: string): Promise<CourseProgress[]> {
  // Course tables may not exist yet on an older database; progress still loads.
  const courses = await listCoursesForUser(userId).catch(() => []);
  return courses.map((course) => ({
    id: course.id,
    title: course.title,
    total: course.wordCount + course.grammarCount,
    learned: course.learnedCount,
  }));
}

/** Everything the progress page and the Today goal ring need, from review_logs and fsrs_cards. */
export async function getProgressForUser(
  user: AuthenticatedUser,
  now = new Date(),
  /** The learner's device time zone, for when today's new-card limit resets. */
  deviceTimeZone: string = STUDY_TIME_ZONE,
): Promise<ProgressResponse> {
  const [progress, readyNow] = await Promise.all([
    loadProgress(user, now),
    countReadyNow(user.id, deviceTimeZone, now),
  ]);
  return { ...progress, readyNow };
}

async function loadProgress(
  user: AuthenticatedUser,
  now: Date,
): Promise<Omit<ProgressResponse, "readyNow">> {
  const todayKey = studyDayKey(now);
  const historyStart = new Date(now.getTime() - (HISTORY_DAYS + 1) * DAY_MS);
  const retentionStart = new Date(now.getTime() - RETENTION_DAYS * DAY_MS);
  const forecastEnd = new Date(now.getTime() + (FORECAST_DAYS + 1) * DAY_MS);

  if (!isDatabaseConfigured()) {
    return buildProgress(await demoInputs(user, now, { historyStart, retentionStart, forecastEnd }));
  }

  const db = getDb();
  const [days, due, retention, cards, goal, activity, courses] = await Promise.all([
    loadDays(db, user.id, historyStart, now),
    loadDue(db, user.id, forecastEnd),
    loadRetention(db, user.id, retentionStart, now),
    loadCards(db, user.id),
    loadGoalMinutes(db, user.id),
    getStudyActivity(db, user.id, now),
    loadCourses(user.id),
  ]);

  return buildProgress({
    timeZone: STUDY_TIME_ZONE,
    todayKey,
    goalMinutes: goal,
    streak: activity.streakCount,
    days,
    due,
    retention,
    cards,
    courses,
  });
}

async function loadDays(
  db: AppDatabase,
  userId: string,
  from: Date,
  to: Date,
): Promise<DayAggregate[]> {
  const rl = schema.reviewLogs;
  const rows = await db
    .select({
      day: localDay(rl.reviewedAt),
      reviews: sql<number>`count(*)`,
      ms: sql<number>`coalesce(sum(least(coalesce(${rl.durationMs}, ${DEFAULT_REVIEW_MS}), ${MAX_REVIEW_MS})), 0)`,
    })
    .from(rl)
    // Offline sync keeps client timestamps; ignore any ahead of the server clock.
    .where(and(eq(rl.userId, userId), gte(rl.reviewedAt, from), lte(rl.reviewedAt, to)))
    .groupBy(sql`1`);
  return rows.map((r) => ({ day: r.day, reviews: Number(r.reviews), ms: Number(r.ms) }));
}

async function loadDue(db: AppDatabase, userId: string, until: Date) {
  const fc = schema.fsrsCards;
  const rows = await db
    .select({ day: localDay(fc.due), due: sql<number>`count(*)` })
    .from(fc)
    .where(and(eq(fc.userId, userId), lte(fc.due, until)))
    .groupBy(sql`1`);
  return rows.map((r) => ({ day: r.day, due: Number(r.due) }));
}

async function loadRetention(db: AppDatabase, userId: string, from: Date, to: Date) {
  const rl = schema.reviewLogs;
  const [row] = await db
    .select({
      remembered: sql<number>`count(*) filter (where ${rl.rating} >= 2)`,
      total: sql<number>`count(*)`,
    })
    .from(rl)
    .where(
      and(
        eq(rl.userId, userId),
        gte(rl.reviewedAt, from),
        lte(rl.reviewedAt, to),
        // First looks at a brand-new card say nothing about memory.
        sql`${rl.state} <> ${CARD_STATE.new}`,
      ),
    );
  return { remembered: Number(row?.remembered ?? 0), total: Number(row?.total ?? 0) };
}

async function loadCards(db: AppDatabase, userId: string): Promise<CardAggregate[]> {
  const fc = schema.fsrsCards;
  const rows = await db
    .select({
      state: fc.state,
      mature: sql<boolean>`${fc.stability} >= ${MATURE_STABILITY_DAYS}`,
      count: sql<number>`count(*)`,
    })
    .from(fc)
    .where(eq(fc.userId, userId))
    .groupBy(sql`1`, sql`2`);
  return rows.map((r) => ({ state: Number(r.state), mature: Boolean(r.mature), count: Number(r.count) }));
}

async function loadGoalMinutes(db: AppDatabase, userId: string): Promise<number> {
  const [row] = await db
    .select({ goal: schema.userProfile.dailyGoalMinutes })
    .from(schema.userProfile)
    .where(eq(schema.userProfile.userId, userId))
    .limit(1);
  return row?.goal ?? DEFAULT_GOAL_MINUTES;
}

async function demoInputs(
  user: AuthenticatedUser,
  now: Date,
  range: { historyStart: Date; retentionStart: Date; forecastEnd: Date },
): Promise<ProgressInputs> {
  const store = getDemoStore();
  const nowMs = now.getTime();
  const days = new Map<string, DayAggregate>();
  let remembered = 0;
  let retentionTotal = 0;
  const reviewDays = new Set<string>();

  for (const log of store.reviewLogs) {
    const at = new Date(log.reviewedAt).getTime();
    if (at > nowMs) continue;
    const day = studyDayKey(new Date(at));
    reviewDays.add(day);
    if (at >= range.historyStart.getTime()) {
      const row = days.get(day) ?? { day, reviews: 0, ms: 0 };
      row.reviews += 1;
      row.ms += cappedMs(log.durationMs);
      days.set(day, row);
    }
    if (at >= range.retentionStart.getTime() && log.state !== CARD_STATE.new) {
      retentionTotal += 1;
      if (log.rating >= 2) remembered += 1;
    }
  }

  const due = new Map<string, number>();
  const cardCounts = new Map<string, CardAggregate>();
  for (const card of store.cards) {
    const dueAt = new Date(card.due);
    if (dueAt.getTime() <= range.forecastEnd.getTime()) {
      const day = studyDayKey(dueAt);
      due.set(day, (due.get(day) ?? 0) + 1);
    }
    const mature = card.stability >= MATURE_STABILITY_DAYS;
    const key = `${card.state}:${mature}`;
    const row = cardCounts.get(key) ?? { state: card.state, mature, count: 0 };
    row.count += 1;
    cardCounts.set(key, row);
  }

  return {
    timeZone: STUDY_TIME_ZONE,
    todayKey: studyDayKey(now),
    goalMinutes: store.profile.dailyGoalMinutes ?? DEFAULT_GOAL_MINUTES,
    streak: computeStreak(reviewDays, studyDayKey(now)),
    days: [...days.values()],
    due: [...due.entries()].map(([day, count]) => ({ day, due: count })),
    retention: { remembered, total: retentionTotal },
    cards: [...cardCounts.values()],
    courses: await loadCourses(user.id),
  };
}
