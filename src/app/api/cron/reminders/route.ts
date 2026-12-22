import { NextResponse } from "next/server";
import { isCronRequest } from "@/lib/auth/cron";
import { runReminderSweep } from "@/lib/reminders/send";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * GET /api/cron/reminders
 * Called once an hour (the next run retries what an interrupted run left unfinished). Sends today's review reminder to each learner whose chosen hour has come.
 */
export async function GET(request: Request) {
  if (!isCronRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  // Vercel Schedules and the GitHub backup both call this; the user agent (self-reported) hints which.
  console.info("[reminders] started by", request.headers.get("user-agent") ?? "unknown");
  const result = await runReminderSweep();
  if (!result) {
    return NextResponse.json(
      { error: "VAPID keys are not configured; no reminders sent." },
      { status: 503 },
    );
  }
  console.info("[reminders] finished", JSON.stringify(result));
  // Sends were attempted and none got through: fail the run so the scheduler shows it.
  const status = result.failed > 0 && result.sent === 0 ? 502 : 200;
  return NextResponse.json(result, { status });
}
