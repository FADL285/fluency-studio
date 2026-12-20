import { NextResponse } from "next/server";
import { z } from "zod";
import { browserSessionUser } from "@/lib/reminders/auth";
import { getPushConfig } from "@/lib/reminders/config";
import { buildReminderMessage } from "@/lib/reminders/message";
import { reminderPayload, sendToUser } from "@/lib/reminders/send";
import { getReminderFacts } from "@/lib/reminders/store";

export const runtime = "nodejs";

const bodySchema = z.object({ endpoint: z.string().min(1).max(2048) });

/**
 * POST /api/reminders/test  { endpoint }
 * Sends the reminder right now to this browser only, so the learner sees whether this
 * device gets it.
 */
export async function POST(request: Request) {
  const user = await browserSessionUser(request);
  if (user instanceof Response) return user;
  const parsed = bodySchema.safeParse(await request.json().catch(() => undefined));
  if (!parsed.success) {
    return NextResponse.json({ error: "Missing subscription endpoint." }, { status: 400 });
  }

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
  const result = await sendToUser(user.id, reminderPayload(message), config, parsed.data.endpoint);
  if (result.sent === 0) {
    return NextResponse.json(
      { error: "This device didn't get it. Turn the reminder off and on again here.", ...result },
      { status: 409 },
    );
  }
  return NextResponse.json(result, { status: 200 });
}
