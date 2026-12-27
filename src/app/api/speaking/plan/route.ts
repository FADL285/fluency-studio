import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import { getPracticePlan } from "@/lib/speaking/practice-plan";

/**
 * GET /api/speaking/plan
 * What the coach will practice with the learner now: today's lesson, words and rules.
 * `conversationId` is the conversation they are carrying on, if any.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const conversationId = new URL(request.url).searchParams.get("conversationId") ?? undefined;
  return NextResponse.json({ plan: await getPracticePlan(user.id, { conversationId }) }, { status: 200 });
}
