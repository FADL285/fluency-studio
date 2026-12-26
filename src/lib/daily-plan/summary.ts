import "server-only";
import { and, count, eq, lte, sql } from "drizzle-orm";
import { countDueWithLimit, NEW_CARD_STATE, startOfDayInTimeZone } from "@/lib/fsrs/daily-limit";
import { getDailyPacing } from "@/lib/fsrs/review-settings";
import type { AuthenticatedUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { getCourseHomeForUser } from "@/lib/courses/store";
import { getStudyActivity, hasSpokenSince, utc } from "@/lib/daily-plan/activity";
import { getBenchmarksForUser, getWeaknessInsightsForUser } from "@/lib/ielts/store";
import type { WeaknessInsightDto } from "@/lib/ielts/types";
import type { DailyPlanSummary } from "@/lib/types/domain";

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
  const seenToday = sql<boolean>`coalesce(${schema.fsrsCards.lastReview} >= ${utc(dayStart)}, false)`;
  const [dueRows, totalRows, profileRows, activity, spokeToday] = await Promise.all([
    db
      .select({ state: schema.fsrsCards.state, seenToday, due: count() })
      .from(schema.fsrsCards)
      .where(
        and(
          eq(schema.fsrsCards.userId, user.id),
          lte(schema.fsrsCards.due, now),
        ),
      )
      // By position: the day start is a bound parameter, so repeating it would not match the select.
      .groupBy(sql`1`, sql`2`),
    db
      .select({ total: count() })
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
      return { streakCount: 0, weeklyMinutes: 0 };
    }),
    hasSpokenSince(db, user.id, dayStart),
  ]);

  const profileRow = profileRows[0];

  let dueNew = 0;
  let dueReviews = 0;
  let secondLook = 0;
  for (const row of dueRows) {
    if (row.state === NEW_CARD_STATE) dueNew += Number(row.due);
    else dueReviews += Number(row.due);
    if (row.state !== NEW_CARD_STATE && row.seenToday) secondLook += Number(row.due);
  }
  const limited = countDueWithLimit({ dueReviews, dueNew, newLeft: pacing.newLeft });

  const summary: DailyPlanSummary = {
    dueCardsCount: limited.due,
    secondLookCount: secondLook,
    spokeToday,
    newCardsWaiting: limited.newHeldBack,
    newCardsPerDay: pacing.settings.newCardsPerDay,
    totalCardsCount: Number(totalRows[0]?.total ?? 0),
    hasBandEvidence: weaknessData.hasBandEvidence,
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
