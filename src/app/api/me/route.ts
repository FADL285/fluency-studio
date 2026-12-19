import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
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
  const [profile, dailyPlan] = await Promise.all([
    getProfileForUser(user),
    buildDailyPlan(user),
  ]);
  return NextResponse.json({ profile, dailyPlan }, { status: 200 });
}
