import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser, type AuthenticatedUser } from "@/lib/auth/session";
import { STUDY_TIME_ZONE } from "@/lib/daily-plan/activity";
import { getPushConfig, isAllowedPushEndpoint } from "@/lib/reminders/config";
import {
  getReminderSettings,
  removeSubscription,
  saveReminderSettings,
  saveSubscription,
} from "@/lib/reminders/store";

const subscriptionSchema = z.object({
  endpoint: z
    .string()
    .max(2048)
    .refine(isAllowedPushEndpoint, "Unsupported push service."),
  keys: z.object({
    p256dh: z.string().min(1).max(256),
    auth: z.string().min(1).max(128),
  }),
});

const putSchema = z.object({
  enabled: z.boolean().optional(),
  hour: z.number().int().min(0).max(23).optional(),
  subscription: subscriptionSchema.optional(),
});

const deleteSchema = z.object({ endpoint: z.string().max(2048) });

async function settingsResponse(user: AuthenticatedUser) {
  const settings = await getReminderSettings(user.id);
  const push = getPushConfig();
  return NextResponse.json(
    {
      ...settings,
      timeZone: STUDY_TIME_ZONE,
      pushAvailable: Boolean(push),
      publicKey: push?.publicKey ?? null,
    },
    { status: 200 },
  );
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

/** GET /api/reminders: the daily reminder settings plus the VAPID public key for subscribing. */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return settingsResponse(user);
}

/**
 * PUT /api/reminders
 * Turns the reminder on or off, changes its hour, and saves this browser's push subscription.
 */
export async function PUT(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = putSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid reminder settings.", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  const { enabled, hour, subscription } = parsed.data;
  if (subscription) {
    if (!getPushConfig()) {
      return NextResponse.json(
        { error: "Notifications are not set up on this server yet." },
        { status: 503 },
      );
    }
    await saveSubscription(
      user.id,
      {
        endpoint: subscription.endpoint,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
      request.headers.get("user-agent")?.slice(0, 300) ?? null,
    );
  }
  if (enabled !== undefined || hour !== undefined) {
    await saveReminderSettings(user.id, { enabled, hour });
  }
  return settingsResponse(user);
}

/** DELETE /api/reminders: forgets this browser's push subscription. */
export async function DELETE(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = deleteSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return NextResponse.json({ error: "Missing subscription endpoint." }, { status: 400 });
  }
  await removeSubscription(user.id, parsed.data.endpoint);
  return settingsResponse(user);
}
