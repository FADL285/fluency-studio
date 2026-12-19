import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import { timeZoneFromRequest } from "@/lib/fsrs/daily-limit";
import { buildDailyPlan } from "@/lib/daily-plan/summary";

/**
 * GET /api/daily-plan
 * Returns the learner's daily plan summary (see buildDailyPlan).
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await buildDailyPlan(user, timeZoneFromRequest(request)), { status: 200 });
}
