import "server-only";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import type { AuthenticatedUser } from "@/lib/auth/session";
import {
  STUDY_TIME_ZONE,
  getStudyActivity,
  studyEvents,
  utc,
  studyDayKey,
} from "@/lib/daily-plan/activity";
import { getDb, schema, type AppDatabase } from "@/lib/db";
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
} from "./compute";
import type { CourseProgress, ProgressResponse } from "./types";

const DAY_MS = 86_400_000;
const DEFAULT_GOAL_MINUTES = 30;

/** Local calendar day of a UTC timestamp column, as YYYY-MM-DD. The zone is a constant. */
function localDay(column: typeof schema.reviewLogs.reviewedAt | typeof schema.fsrsCards.due) {
  return sql<string>`to_char(${column} at time zone 'UTC' at time zone ${sql.raw(`'${STUDY_TIME_ZONE}'`)}, 'YYYY-MM-DD')`;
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

/** Everything the progress page and the Today goal ring need, from what the learner did and their cards. */
export async function getProgressForUser(
  user: Pick<AuthenticatedUser, "id">,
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
  user: Pick<AuthenticatedUser, "id">,
  now: Date,
): Promise<Omit<ProgressResponse, "readyNow">> {
  const todayKey = studyDayKey(now);
  const historyStart = new Date(now.getTime() - (HISTORY_DAYS + 1) * DAY_MS);
  const retentionStart = new Date(now.getTime() - RETENTION_DAYS * DAY_MS);
  const forecastEnd = new Date(now.getTime() + (FORECAST_DAYS + 1) * DAY_MS);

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
  const rows = await db
    .select({
      day: sql<string>`to_char(at at time zone 'UTC' at time zone ${sql.raw(`'${STUDY_TIME_ZONE}'`)}, 'YYYY-MM-DD')`,
      reviews: sql<number>`count(*) filter (where kind = 'review')`,
      ms: sql<number>`sum(ms)`,
      speakingMs: sql<number>`coalesce(sum(ms) filter (where kind = 'speaking'), 0)`,
      quizMs: sql<number>`coalesce(sum(ms) filter (where kind = 'quiz'), 0)`,
      listeningMs: sql<number>`coalesce(sum(ms) filter (where kind = 'listening'), 0)`,
    })
    .from(studyEvents(userId))
    // Offline sync keeps client timestamps; ignore any ahead of the server clock.
    .where(sql`at >= ${utc(from)} and at <= ${utc(to)}`)
    .groupBy(sql`1`);
  return rows.map((r) => ({
    day: r.day,
    reviews: Number(r.reviews),
    ms: Number(r.ms),
    speakingMs: Number(r.speakingMs),
    listeningMs: Number(r.listeningMs),
    quizMs: Number(r.quizMs),
  }));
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
