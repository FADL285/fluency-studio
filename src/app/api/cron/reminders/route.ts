import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runReminderSweep } from "@/lib/reminders/send";

export const runtime = "nodejs";
export const maxDuration = 60;

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/** Only the scheduler, which holds CRON_SECRET, may run the sweep. */
function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}

/**
 * GET /api/cron/reminders
 * Called every hour. Sends today's review reminder to each learner whose chosen hour has come.
 */
export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await runReminderSweep();
  if (!result) {
    return NextResponse.json(
      { error: "VAPID keys are not configured; no reminders sent." },
      { status: 503 },
    );
  }
  return NextResponse.json(result, { status: 200 });
}
