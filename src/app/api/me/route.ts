import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import { timeZoneFromRequest } from "@/lib/fsrs/daily-limit";
import { buildDailyPlan } from "@/lib/daily-plan/summary";
import { getProfileForUser } from "@/lib/profile/load";

/**
 * GET /api/me
 * Everything the app shell needs in one request: the learner's profile and today's plan.
 * One function call and one auth check, instead of one per endpoint.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  // The plan failing must not hide who is signed in: the shell still needs the profile.
  const [profile, dailyPlan] = await Promise.all([
    getProfileForUser(user),
    buildDailyPlan(user, timeZoneFromRequest(request)).catch((err: unknown) => {
      console.error("[api/me] daily plan failed", err);
      return null;
    }),
  ]);
  return NextResponse.json(
    {
      profile,
      dailyPlan,
      ...(dailyPlan ? {} : { dailyPlanError: "Could not load today's study plan." }),
    },
    { status: 200 },
  );
}
