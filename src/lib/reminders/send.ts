import { WebPushError, sendNotification } from "web-push";
import { STUDY_TIME_ZONE } from "@/lib/daily-plan/activity";
import { getPushConfig, isAllowedPushEndpoint, type PushConfig } from "./config";
import { buildReminderMessage, type ReminderMessage } from "./message";
import {
  claimDueReminders,
  deliveredToday,
  forgetEndpoint,
  getReminderFacts,
  listSubscriptions,
  finishClaim,
  markDelivered,
  releaseClaim,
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

/**
 * Sends one payload to every device of a user (or only the one with `onlyEndpoint`),
 * dropping devices the push service has forgotten.
 */
export async function sendToUser(
  userId: string,
  payload: PushPayload,
  config: PushConfig,
  onlyEndpoint?: string,
  /**
   * The daily sweep records when it delivered (so a retried claim never resends); a test
   * send doesn't.
   */
  options: { deliveredAt?: Date } = {},
): Promise<SendResult> {
  const result: SendResult = { sent: 0, removed: 0, failed: 0 };
  const all = await listSubscriptions(userId);
  // Only "no endpoint given" means every device; any given endpoint is a strict filter.
  const subscriptions =
    onlyEndpoint === undefined ? all : all.filter((s) => s.endpoint === onlyEndpoint);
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
        if (options.deliveredAt) {
          await markDelivered(sub.endpoint, options.deliveredAt).catch(() => undefined);
        }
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
  /** Users given back to the next run because every send to them failed. */
  retried: number;
  /** True when the time budget ran out with users still waiting; the next run continues. */
  more: boolean;
}

/** Users claimed and sent to at once; each send times out after 10 s. */
export const SWEEP_BATCH_SIZE = 10;
/** Stop claiming new batches after this long, well inside the route's 60 s limit. */
export const SWEEP_BUDGET_MS = 35_000;

type UserOutcome = "notified" | "skipped" | "retry" | "none";

async function remindUser(
  userId: string,
  now: Date,
  config: PushConfig,
  totals: SweepResult,
): Promise<UserOutcome> {
  try {
    // A claim taken over from a run that died may already have been delivered.
    if (await deliveredToday(userId, now)) {
      await finishClaim(userId, now);
      return "skipped";
    }
    const message = buildReminderMessage(await getReminderFacts(userId, now));
    if (!message) {
      await finishClaim(userId, now);
      return "skipped";
    }
    const result = await sendToUser(userId, reminderPayload(message), config, undefined, {
      deliveredAt: now,
    });
    totals.sent += result.sent;
    totals.removed += result.removed;
    totals.failed += result.failed;
    if (result.sent > 0) {
      // Delivered either way. If marking the day done still fails, deliveredToday() stops a
      // later run from sending it again.
      await finishClaim(userId, now).catch((err) =>
        console.error("[reminders] finish failed", err instanceof Error ? err.message : err),
      );
      return "notified";
    }
    // Every device failed for a passing reason: let the next hourly run try again today.
    if (result.failed > 0) {
      await releaseClaim(userId, now);
      return "retry";
    }
    await finishClaim(userId, now);
    return "none";
  } catch (err) {
    totals.failed += 1;
    console.error("[reminders] user failed", err instanceof Error ? err.message : err);
    await releaseClaim(userId, now).catch(() => undefined);
    return "retry";
  }
}

/**
 * The hourly cron job: every user whose reminder hour has come today gets one reminder,
 * but only when cards are actually due. Users are claimed in small batches; whoever the
 * time budget doesn't reach stays unclaimed for the next run.
 */
export async function runReminderSweep(
  now = new Date(),
  options: { batchSize?: number; budgetMs?: number } = {},
): Promise<SweepResult | null> {
  const config = getPushConfig();
  if (!config) return null;

  const batchSize = options.batchSize ?? SWEEP_BATCH_SIZE;
  const budgetMs = options.budgetMs ?? SWEEP_BUDGET_MS;
  const started = Date.now();
  const hour = studyHour(now);
  const totals: SweepResult = {
    users: 0,
    notified: 0,
    skipped: 0,
    sent: 0,
    removed: 0,
    failed: 0,
    retried: 0,
    more: false,
  };
  const seen = new Set<string>();

  for (;;) {
    if (Date.now() - started > budgetMs) {
      totals.more = true;
      break;
    }
    const userIds = await claimDueReminders(now, hour, batchSize, [...seen]);
    if (userIds.length === 0) break;
    userIds.forEach((id) => seen.add(id));
    totals.users += userIds.length;
    const outcomes = await Promise.all(userIds.map((id) => remindUser(id, now, config, totals)));
    for (const outcome of outcomes) {
      if (outcome === "notified") totals.notified += 1;
      else if (outcome === "skipped") totals.skipped += 1;
      else if (outcome === "retry") totals.retried += 1;
    }
    if (userIds.length < batchSize) break;
  }
  return totals;
}
