import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import { getPushConfig } from "@/lib/reminders/config";
import { buildReminderMessage } from "@/lib/reminders/message";
import { reminderPayload, sendToUser } from "@/lib/reminders/send";
import { getReminderFacts } from "@/lib/reminders/store";

export const runtime = "nodejs";

/**
 * POST /api/reminders/test
 * Sends the reminder to this user's devices right now, so they can see what it looks like.
 */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const config = getPushConfig();
  if (!config) {
    return NextResponse.json(
      { error: "Notifications are not set up on this server yet." },
      { status: 503 },
    );
  }

  const message = buildReminderMessage(await getReminderFacts(user.id)) ?? {
    title: "Reminders are on",
    body: "No cards are due right now. We'll remind you when there are.",
    url: "/progress",
  };
  const result = await sendToUser(user.id, reminderPayload(message), config);
  if (result.sent === 0) {
    return NextResponse.json(
      { error: "No device received it. Turn reminders off and on again on this device.", ...result },
      { status: 409 },
    );
  }
  return NextResponse.json(result, { status: 200 });
}
