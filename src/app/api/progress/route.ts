import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import { timeZoneFromRequest } from "@/lib/fsrs/daily-limit";
import { getProgressForUser } from "@/lib/progress/store";

/**
 * GET /api/progress
 * Today's goal minutes, streak, 12-week history, 7-day forecast, recall rate and card maturity.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await getProgressForUser(user, new Date(), timeZoneFromRequest(request)), { status: 200 });
}
