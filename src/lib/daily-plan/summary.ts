import "server-only";
import { and, count, eq, lte, ne, sql } from "drizzle-orm";
import { countDueWithLimit, NEW_CARD_STATE, startOfDayInTimeZone } from "@/lib/fsrs/daily-limit";
import { getDailyPacing } from "@/lib/fsrs/review-settings";
import { FIRST_STEP_MS, RELEARNING_STEP_MS } from "@/lib/fsrs/scheduler";
import type { AuthenticatedUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { getNextPathLesson } from "@/lib/curriculum/store";
import { getCourseHomeForUser } from "@/lib/courses/store";
import { STUDY_TIME_ZONE, getStudyActivity, countTalksSince, utc } from "@/lib/daily-plan/activity";
import { getBenchmarksForUser, getWeaknessInsightsForUser } from "@/lib/ielts/store";
import type { WeaknessInsightDto } from "@/lib/ielts/types";
import type { DailyPlanSummary } from "@/lib/types/domain";
import { State } from "ts-fsrs";

export interface DailyPlanResponse extends DailyPlanSummary {
  weaknessInsights: WeaknessInsightDto[];
  benchmarkDue: Awaited<ReturnType<typeof getBenchmarksForUser>>["dueInfo"];
}

/**
 * Live FSRS due card count (with the daily new-card limit applied), streak, weekly minutes, overall CEFR, estimated IELTS band,
 * Egyptian Arabic weakness focus, ranked Weakness-First Coaching Insights, 30-day EF SET due flag,
 * and the learner's course home.
 */
export async function buildDailyPlan(
  user: Pick<AuthenticatedUser, "id">,
  timeZone = "UTC",
  /** Leaves listening cards out of the counts, for a chat that can't play them. */
  { skipListening = false }: { skipListening?: boolean } = {},
): Promise<DailyPlanResponse> {
  const now = new Date();
  const [{ dueInfo }, weaknessData, courseHome, pacing] = await Promise.all([
    getBenchmarksForUser(user.id),
    getWeaknessInsightsForUser(user.id),
    // Course tables may not exist yet (before `pnpm db:push`); Today still loads.
    getCourseHomeForUser(user.id).catch(() => null),
    getDailyPacing(user.id, timeZone, now),
  ]);

  const db = getDb();
  const dayStart = startOfDayInTimeZone(now, timeZone);
  const { state, due, lastReview } = schema.fsrsCards;
  // The same rule as wasJustForgotten: the wait tells whether the last answer was Again.
  const forgotten = sql`(${due} - ${lastReview} <= case ${state} when ${State.Learning}::integer then ${FIRST_STEP_MS}::integer when ${State.Relearning}::integer then ${RELEARNING_STEP_MS}::integer end * interval '1 millisecond')`;
  const secondLookOnly = sql<boolean>`coalesce(${lastReview} >= ${utc(dayStart)} and not coalesce(${forgotten}, false), false)`;
  const [dueRows, totalRows, profileRows, activity, spokenToday] = await Promise.all([
    db
      .select({ state, secondLookOnly, due: count() })
      .from(schema.fsrsCards)
      .where(
        and(
          eq(schema.fsrsCards.userId, user.id),
          lte(schema.fsrsCards.due, now),
          skipListening ? ne(schema.fsrsCards.itemType, "vocab_listen") : undefined,
        ),
      )
      // By position: the day start is a bound parameter, so repeating it would not match the select.
      .groupBy(sql`1`, sql`2`),
    db
      .select({ total: count(), reviewed: count(lastReview) })
      .from(schema.fsrsCards)
      .where(eq(schema.fsrsCards.userId, user.id)),
    db
      .select()
      .from(schema.userProfile)
      .where(eq(schema.userProfile.userId, user.id))
      .limit(1),
    // Streak and minutes are extras: if they fail, Today still loads with zeros.
    getStudyActivity(db, user.id, now).catch((error: unknown) => {
      console.error("[daily-plan] study activity unavailable", error);
      return { streakCount: 0, studiedToday: false, weeklyMinutes: 0 };
    }),
    // The study day, like the minutes and the streak that the conversation counts toward.
    countTalksSince(db, user.id, startOfDayInTimeZone(now, STUDY_TIME_ZONE)),
  ]);

  const profileRow = profileRows[0];
  const pathLesson = await getNextPathLesson(user.id, profileRow?.cefrBySkill).catch((error: unknown) => {
    console.error("[daily-plan] path lesson unavailable", error);
    return null;
  });

  let dueNew = 0;
  let dueReviews = 0;
  let secondLook = 0;
  for (const row of dueRows) {
    if (row.state === NEW_CARD_STATE) dueNew += Number(row.due);
    else dueReviews += Number(row.due);
    if (row.state !== NEW_CARD_STATE && row.secondLookOnly) secondLook += Number(row.due);
  }
  const limited = countDueWithLimit({ dueReviews, dueNew, newLeft: pacing.newLeft });

  const summary: DailyPlanSummary = {
    dueCardsCount: limited.due,
    secondLookCount: secondLook,
    talksToday: spokenToday.talks,
    conversationsToday: spokenToday.conversations,
    newCardsWaiting: limited.newHeldBack,
    newCardsPerDay: pacing.settings.newCardsPerDay,
    totalCardsCount: Number(totalRows[0]?.total ?? 0),
    hasReviewed: Number(totalRows[0]?.reviewed ?? 0) > 0,
    hasBandEvidence: weaknessData.hasBandEvidence,
    pathLesson,
    courseHome,
    streakCount: activity.streakCount,
    weeklyMinutes: activity.weeklyMinutes,
    estimatedIeltsBand: weaknessData.bandEstimator.overallBand,
    weaknessFocusAr:
      weaknessData.personalInsights[0]?.summaryAr ??
      profileRow?.weaknessFocusAr?.trim() ??
      "",
  };

  return {
    ...summary,
    weaknessInsights: weaknessData.personalInsights.slice(0, 3),
    benchmarkDue: dueInfo,
  };
}
