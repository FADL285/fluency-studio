import { and, eq, lte } from "drizzle-orm";
import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import {
  computeOverallCefr,
  getDb,
  isDatabaseConfigured,
  schema,
} from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";
import {
  getBenchmarksForUser,
  getWeaknessInsightsForUser,
} from "@/lib/ielts/store";
import type { DailyPlanSummary } from "@/lib/types/domain";

/**
 * GET /api/daily-plan
 * Returns live FSRS due card count, streak, weekly minutes, overall CEFR, estimated IELTS band,
 * Egyptian Arabic weakness focus, ranked Weakness-First Coaching Insights, and 30-day EF SET due flag.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const [{ dueInfo }, weaknessData] = await Promise.all([
    getBenchmarksForUser(user.id),
    getWeaknessInsightsForUser(user.id),
  ]);

  if (!isDatabaseConfigured()) {
    const store = getDemoStore();
    const dueCardsCount = store.cards.filter(
      (card) => new Date(card.due).getTime() <= now.getTime(),
    ).length;

    const summary: DailyPlanSummary = {
      dueCardsCount,
      streakCount: store.stats.streakCount,
      weeklyMinutes: store.stats.weeklyMinutes,
      overallCefr: computeOverallCefr(store.profile.cefrBySkill),
      estimatedIeltsBand: weaknessData.bandEstimator.overallBand,
      weaknessFocusAr: weaknessData.topFocusAr || store.stats.weaknessFocusAr,
    };

    return NextResponse.json(
      {
        ...summary,
        weaknessInsights: weaknessData.insights.slice(0, 3),
        benchmarkDue: dueInfo,
      },
      { status: 200 },
    );
  }

  const db = getDb();
  const [dueRows, profileRows] = await Promise.all([
    db
      .select({ id: schema.fsrsCards.id })
      .from(schema.fsrsCards)
      .where(
        and(
          eq(schema.fsrsCards.userId, user.id),
          lte(schema.fsrsCards.due, now),
        ),
      ),
    db
      .select()
      .from(schema.userProfile)
      .where(eq(schema.userProfile.userId, user.id))
      .limit(1),
  ]);

  const profileRow = profileRows[0];
  const cefrBySkill = profileRow?.cefrBySkill ?? {
    reading: "B2",
    listening: "B2",
    writing: "B1",
    speaking: "B1",
  };

  const summary: DailyPlanSummary = {
    dueCardsCount: dueRows.length,
    streakCount: profileRow?.streakCount ?? 0,
    weeklyMinutes: profileRow?.weeklyMinutes ?? 0,
    overallCefr: computeOverallCefr(cefrBySkill),
    estimatedIeltsBand: weaknessData.bandEstimator.overallBand,
    weaknessFocusAr:
      weaknessData.topFocusAr ||
      profileRow?.weaknessFocusAr?.trim() ||
      "ابدأ بمراجعة الكلمات المستحقة النهاردة وسجّل 3 تعبيرات جديدة من يومك.",
  };

  return NextResponse.json(
    {
      ...summary,
      weaknessInsights: weaknessData.insights.slice(0, 3),
      benchmarkDue: dueInfo,
    },
    { status: 200 },
  );
}
