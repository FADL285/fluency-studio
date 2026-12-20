import { NextResponse } from "next/server";
import { z } from "zod";
import { type AuthenticatedUser } from "@/lib/auth/session";
import { browserSessionUser } from "@/lib/reminders/auth";
import { STUDY_TIME_ZONE } from "@/lib/daily-plan/activity";
import { getPushConfig, isAllowedPushEndpoint } from "@/lib/reminders/config";
import {
  endpointOwner,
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
  /** The endpoint this subscription replaces after the browser rotated it. */
  replaces: z.string().max(2048).optional(),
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
  const user = await browserSessionUser(request);
  if (user instanceof Response) return user;
  return settingsResponse(user);
}

/**
 * PUT /api/reminders
 * Turns the reminder on or off, changes its hour, and saves this browser's push subscription.
 */
export async function PUT(request: Request) {
  const user = await browserSessionUser(request);
  if (user instanceof Response) return user;

  const parsed = putSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid reminder settings.", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  const { enabled, hour, subscription, replaces } = parsed.data;
  if (subscription) {
    if (!getPushConfig()) {
      return NextResponse.json(
        { error: "Notifications are not set up on this server yet." },
        { status: 503 },
      );
    }
    if (replaces) {
      // A rotated subscription stays with the account that owned the old one, even if
      // someone else is signed in on this browser now.
      const owner = await endpointOwner(replaces);
      if (owner && owner !== user.id) {
        return NextResponse.json(
          { error: "This device's reminder belongs to another account." },
          { status: 409 },
        );
      }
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
    // Only after the new subscription is saved is the old one dropped.
    if (replaces && replaces !== subscription.endpoint) {
      await removeSubscription(user.id, replaces);
    }
  }
  if (enabled !== undefined || hour !== undefined) {
    await saveReminderSettings(user.id, { enabled, hour });
  }
  return settingsResponse(user);
}

/**
 * DELETE /api/reminders: forgets this browser's push subscription. The reminder stays on
 * for the user's other devices and switches off with the last one.
 */
export async function DELETE(request: Request) {
  const user = await browserSessionUser(request);
  if (user instanceof Response) return user;

  const parsed = deleteSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return NextResponse.json({ error: "Missing subscription endpoint." }, { status: 400 });
  }
  await removeSubscription(user.id, parsed.data.endpoint);
  return settingsResponse(user);
}
