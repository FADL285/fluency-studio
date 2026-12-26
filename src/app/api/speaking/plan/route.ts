import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import { getPracticePlan } from "@/lib/speaking/practice-plan";

/**
 * GET /api/speaking/plan
 * What the coach will practice with the learner now: today's lesson, words and rules.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ plan: await getPracticePlan(user.id) }, { status: 200 });
}
