import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import { timeZoneFromRequest } from "@/lib/fsrs/daily-limit";
import { loadReviewQueue } from "@/lib/fsrs/review-queue";

/**
 * GET /api/fsrs/cards?includeAll=false&lessonId=&courseId=
 * Returns the learner's review queue; see `loadReviewQueue`.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const queue = await loadReviewQueue(user.id, {
    timeZone: timeZoneFromRequest(request),
    includeAll: searchParams.get("includeAll") === "true",
    lessonId: searchParams.get("lessonId") ?? undefined,
    courseId: searchParams.get("courseId") ?? undefined,
  });
  if (!queue) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return NextResponse.json({ userId: user.id, ...queue }, { status: 200 });
}
