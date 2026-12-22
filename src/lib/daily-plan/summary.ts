import "server-only";
import { and, count, eq, lte } from "drizzle-orm";
import { countDueWithLimit, NEW_CARD_STATE } from "@/lib/fsrs/daily-limit";
import { getDailyPacing } from "@/lib/fsrs/review-settings";
import type { AuthenticatedUser } from "@/lib/auth/session";
import {
  computeOverallCefr,
  getDb,
  isDatabaseConfigured,
  schema,
} from "@/lib/db";
import { getCourseHomeForUser } from "@/lib/courses/store";
import { getDemoStore } from "@/lib/demo/store";
import { getStudyActivity } from "@/lib/daily-plan/activity";
import {
  getBenchmarksForUser,
  getWeaknessInsightsForUser,
} from "@/lib/ielts/store";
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
  user: AuthenticatedUser,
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

  if (!isDatabaseConfigured()) {
    const store = getDemoStore();
    const dueCards = store.cards.filter(
      (card) => new Date(card.due).getTime() <= now.getTime(),
    );
    const dueNew = dueCards.filter((card) => card.state === NEW_CARD_STATE).length;
    const limited = countDueWithLimit({
      dueReviews: dueCards.length - dueNew,
      dueNew,
      newLeft: pacing.newLeft,
    });

    const summary: DailyPlanSummary = {
      dueCardsCount: limited.due,
      newCardsWaiting: limited.newHeldBack,
      newCardsPerDay: pacing.settings.newCardsPerDay,
      totalCardsCount: store.cards.length,
      hasBandEvidence: weaknessData.hasBandEvidence,
      courseHome,
      streakCount: store.stats.streakCount,
      weeklyMinutes: store.stats.weeklyMinutes,
      overallCefr: computeOverallCefr(store.profile.cefrBySkill),
      estimatedIeltsBand: weaknessData.bandEstimator.overallBand,
      weaknessFocusAr:
        weaknessData.personalInsights[0]?.summaryAr ?? "",
    };

    return {
    ...summary,
    weaknessInsights: weaknessData.personalInsights.slice(0, 3),
    benchmarkDue: dueInfo,
  };
  }

  const db = getDb();
  const [dueRows, totalRows, profileRows, activity] = await Promise.all([
    db
      .select({ state: schema.fsrsCards.state, due: count() })
      .from(schema.fsrsCards)
      .where(
        and(
          eq(schema.fsrsCards.userId, user.id),
          lte(schema.fsrsCards.due, now),
        ),
      )
      .groupBy(schema.fsrsCards.state),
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
  ]);

  const profileRow = profileRows[0];
  const cefrBySkill = profileRow?.cefrBySkill ?? {
    reading: "B2",
    listening: "B2",
    writing: "B1",
    speaking: "B1",
  };

  let dueNew = 0;
  let dueReviews = 0;
  for (const row of dueRows) {
    if (row.state === NEW_CARD_STATE) dueNew += Number(row.due);
    else dueReviews += Number(row.due);
  }
  const limited = countDueWithLimit({ dueReviews, dueNew, newLeft: pacing.newLeft });

  const summary: DailyPlanSummary = {
    dueCardsCount: limited.due,
    newCardsWaiting: limited.newHeldBack,
    newCardsPerDay: pacing.settings.newCardsPerDay,
    totalCardsCount: Number(totalRows[0]?.total ?? 0),
    hasBandEvidence: weaknessData.hasBandEvidence,
    courseHome,
    streakCount: activity.streakCount,
    weeklyMinutes: activity.weeklyMinutes,
    overallCefr: computeOverallCefr(cefrBySkill),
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
