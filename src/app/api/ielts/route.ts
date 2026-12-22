import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import { getDb, isDatabaseConfigured, schema } from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";
import { getIeltsAttemptsForUser, getWeaknessInsightsForUser } from "@/lib/ielts/store";
import {
  IELTS_LISTENING_DRILLS,
  IELTS_READING_DRILLS,
  IELTS_SPEAKING_PROMPTS,
  IELTS_WRITING_PROMPTS,
} from "@/lib/ielts/content";
import type { IeltsTrack } from "@/lib/types/domain";

/**
 * GET /api/ielts
 * Returns user's default IELTS track, Writing/Speaking/Reading/Listening prompt sets,
 * past attempts, Band Estimator, and Top 3 actionable gaps.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let track: IeltsTrack = "general";
  let targetBand = 8.0;

  if (!isDatabaseConfigured()) {
    const demoStore = getDemoStore();
    track = demoStore.profile.ieltsTrack;
    targetBand = demoStore.profile.targetIeltsBand;
  } else {
    const db = getDb();
    const [profileRow] = await db
      .select({
        ieltsTrack: schema.userProfile.ieltsTrack,
        targetIeltsBand: schema.userProfile.targetIeltsBand,
      })
      .from(schema.userProfile)
      .where(eq(schema.userProfile.userId, user.id))
      .limit(1);

    if (profileRow) {
      track = profileRow.ieltsTrack;
      targetBand = profileRow.targetIeltsBand;
    }
  }

  const [attempts, weaknessData] = await Promise.all([
    getIeltsAttemptsForUser(user.id),
    getWeaknessInsightsForUser(user.id),
  ]);

  return NextResponse.json(
    {
      track,
      targetBand,
      prompts: {
        writing: IELTS_WRITING_PROMPTS,
        speaking: IELTS_SPEAKING_PROMPTS,
        reading: IELTS_READING_DRILLS,
        listening: IELTS_LISTENING_DRILLS,
      },
      attempts,
      bandEstimator: weaknessData.bandEstimator,
      topGaps: weaknessData.insights.slice(0, 3),
      allInsights: weaknessData.insights,
    },
    { status: 200 },
  );
}
