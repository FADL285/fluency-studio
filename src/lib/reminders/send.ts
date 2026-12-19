import { WebPushError, sendNotification } from "web-push";
import { STUDY_TIME_ZONE } from "@/lib/daily-plan/activity";
import { getPushConfig, isAllowedPushEndpoint, type PushConfig } from "./config";
import { buildReminderMessage, type ReminderMessage } from "./message";
import {
  claimDueReminders,
  forgetEndpoint,
  getReminderFacts,
  listSubscriptions,
  markDelivered,
} from "./store";

/** What the browser's service worker receives. */
export interface PushPayload extends ReminderMessage {
  tag: string;
}

export interface SendResult {
  sent: number;
  removed: number;
  failed: number;
}

/** A notification nobody saw in 12 hours is stale: tomorrow brings a fresh one. */
const REMINDER_TTL_SECONDS = 12 * 60 * 60;

/** Sends one payload to every device of a user, dropping devices the push service has forgotten. */
export async function sendToUser(
  userId: string,
  payload: PushPayload,
  config: PushConfig,
): Promise<SendResult> {
  const result: SendResult = { sent: 0, removed: 0, failed: 0 };
  const subscriptions = await listSubscriptions(userId);
  const body = JSON.stringify(payload);

  await Promise.all(
    subscriptions.map(async (sub) => {
      if (!isAllowedPushEndpoint(sub.endpoint)) {
        await forgetEndpoint(sub.endpoint);
        result.removed += 1;
        return;
      }
      try {
        await sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          body,
          {
            vapidDetails: config,
            TTL: REMINDER_TTL_SECONDS,
            urgency: "normal",
            topic: payload.tag,
            timeout: 10_000,
          },
        );
        result.sent += 1;
        await markDelivered(sub.endpoint, new Date()).catch(() => undefined);
      } catch (err) {
        if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) {
          await forgetEndpoint(sub.endpoint);
          result.removed += 1;
          return;
        }
        result.failed += 1;
        console.error("[reminders] push failed", {
          status: err instanceof WebPushError ? err.statusCode : undefined,
          host: new URL(sub.endpoint).host,
        });
      }
    }),
  );
  return result;
}

/** Current hour (0-23) in the study time zone. */
export function studyHour(now: Date): number {
  const hour = new Intl.DateTimeFormat("en-GB", {
    timeZone: STUDY_TIME_ZONE,
    hour: "2-digit",
    hourCycle: "h23",
  }).format(now);
  return Number(hour);
}

export function reminderPayload(message: ReminderMessage): PushPayload {
  return { ...message, tag: "daily-review" };
}

export interface SweepResult {
  users: number;
  notified: number;
  skipped: number;
  sent: number;
  removed: number;
  failed: number;
}

/**
 * The hourly cron job: every user whose reminder hour has come today gets one reminder,
 * but only when cards are actually due.
 */
export async function runReminderSweep(now = new Date()): Promise<SweepResult | null> {
  const config = getPushConfig();
  if (!config) return null;

  const userIds = await claimDueReminders(now, studyHour(now));
  const totals: SweepResult = { users: userIds.length, notified: 0, skipped: 0, sent: 0, removed: 0, failed: 0 };

  for (const userId of userIds) {
    try {
      const message = buildReminderMessage(await getReminderFacts(userId, now));
      if (!message) {
        totals.skipped += 1;
        continue;
      }
      const result = await sendToUser(userId, reminderPayload(message), config);
      if (result.sent > 0) totals.notified += 1;
      totals.sent += result.sent;
      totals.removed += result.removed;
      totals.failed += result.failed;
    } catch (err) {
      totals.failed += 1;
      console.error("[reminders] user failed", err instanceof Error ? err.message : err);
    }
  }
  return totals;
}
