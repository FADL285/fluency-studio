import { and, count, eq, gte, lte, sql } from "drizzle-orm";
import { STUDY_TIME_ZONE, getStudyActivity, studyDayKey } from "@/lib/daily-plan/activity";
import { getDb, isDatabaseConfigured, schema } from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";
import type { ReminderFacts } from "./message";

export const DEFAULT_REMINDER_HOUR = 20;

export interface ReminderSettings {
  enabled: boolean;
  /** Local hour (0-23) in the study time zone. */
  hour: number;
  /** Browsers/devices that will receive the reminder. */
  devices: number;
}

export interface StoredSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface DemoReminderState {
  enabled: boolean;
  hour: number;
  subscriptions: Map<string, StoredSubscription & { userId: string }>;
}

const globalForReminders = globalThis as typeof globalThis & {
  __fluencyStudioDemoReminders?: Map<string, DemoReminderState>;
};

/** Local Demo Mode keeps reminder settings in memory, per user. */
function demoState(userId: string): DemoReminderState {
  globalForReminders.__fluencyStudioDemoReminders ??= new Map();
  const all = globalForReminders.__fluencyStudioDemoReminders;
  let state = all.get(userId);
  if (!state) {
    state = { enabled: false, hour: DEFAULT_REMINDER_HOUR, subscriptions: new Map() };
    all.set(userId, state);
  }
  return state;
}

export async function getReminderSettings(userId: string): Promise<ReminderSettings> {
  if (!isDatabaseConfigured()) {
    const state = demoState(userId);
    return { enabled: state.enabled, hour: state.hour, devices: state.subscriptions.size };
  }
  const db = getDb();
  const [[row], [devices]] = await Promise.all([
    db
      .select({ enabled: schema.studyReminders.enabled, hour: schema.studyReminders.reminderHour })
      .from(schema.studyReminders)
      .where(eq(schema.studyReminders.userId, userId))
      .limit(1),
    db
      .select({ n: count() })
      .from(schema.pushSubscriptions)
      .where(eq(schema.pushSubscriptions.userId, userId)),
  ]);
  return {
    enabled: row?.enabled ?? false,
    hour: row?.hour ?? DEFAULT_REMINDER_HOUR,
    devices: Number(devices?.n ?? 0),
  };
}

export async function saveReminderSettings(
  userId: string,
  update: { enabled?: boolean; hour?: number },
): Promise<void> {
  if (!isDatabaseConfigured()) {
    const state = demoState(userId);
    if (update.enabled !== undefined) state.enabled = update.enabled;
    if (update.hour !== undefined) state.hour = update.hour;
    return;
  }
  const now = new Date();
  const set: Partial<typeof schema.studyReminders.$inferInsert> = { updatedAt: now };
  if (update.enabled !== undefined) set.enabled = update.enabled;
  if (update.hour !== undefined) {
    set.reminderHour = update.hour;
    // A new time today should still fire today if it has not passed yet.
    set.lastSentDay = null;
  }
  await getDb()
    .insert(schema.studyReminders)
    .values({
      userId,
      enabled: update.enabled ?? false,
      reminderHour: update.hour ?? DEFAULT_REMINDER_HOUR,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({ target: schema.studyReminders.userId, set });
}

/** Saves this browser's push subscription. The same endpoint always belongs to whoever saved it last. */
export async function saveSubscription(
  userId: string,
  subscription: StoredSubscription,
  userAgent: string | null,
): Promise<void> {
  if (!isDatabaseConfigured()) {
    for (const state of globalForReminders.__fluencyStudioDemoReminders?.values() ?? []) {
      state.subscriptions.delete(subscription.endpoint);
    }
    demoState(userId).subscriptions.set(subscription.endpoint, { ...subscription, userId });
    return;
  }
  const now = new Date();
  await getDb()
    .insert(schema.pushSubscriptions)
    .values({
      id: crypto.randomUUID(),
      userId,
      endpoint: subscription.endpoint,
      p256dh: subscription.p256dh,
      auth: subscription.auth,
      userAgent,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: schema.pushSubscriptions.endpoint,
      set: {
        userId,
        p256dh: subscription.p256dh,
        auth: subscription.auth,
        userAgent,
        updatedAt: now,
      },
    });
}

export async function removeSubscription(userId: string, endpoint: string): Promise<void> {
  if (!isDatabaseConfigured()) {
    demoState(userId).subscriptions.delete(endpoint);
    return;
  }
  await getDb()
    .delete(schema.pushSubscriptions)
    .where(
      and(
        eq(schema.pushSubscriptions.userId, userId),
        eq(schema.pushSubscriptions.endpoint, endpoint),
      ),
    );
}

/** Drops a subscription the push service says is gone (404/410), whoever owns it. */
export async function forgetEndpoint(endpoint: string): Promise<void> {
  if (!isDatabaseConfigured()) {
    for (const state of globalForReminders.__fluencyStudioDemoReminders?.values() ?? []) {
      state.subscriptions.delete(endpoint);
    }
    return;
  }
  await getDb()
    .delete(schema.pushSubscriptions)
    .where(eq(schema.pushSubscriptions.endpoint, endpoint));
}

export async function markDelivered(endpoint: string, at: Date): Promise<void> {
  if (!isDatabaseConfigured()) return;
  await getDb()
    .update(schema.pushSubscriptions)
    .set({ lastSuccessAt: at })
    .where(eq(schema.pushSubscriptions.endpoint, endpoint));
}

export async function listSubscriptions(userId: string): Promise<StoredSubscription[]> {
  if (!isDatabaseConfigured()) {
    return [...demoState(userId).subscriptions.values()].map(({ endpoint, p256dh, auth }) => ({
      endpoint,
      p256dh,
      auth,
    }));
  }
  return getDb()
    .select({
      endpoint: schema.pushSubscriptions.endpoint,
      p256dh: schema.pushSubscriptions.p256dh,
      auth: schema.pushSubscriptions.auth,
    })
    .from(schema.pushSubscriptions)
    .where(eq(schema.pushSubscriptions.userId, userId));
}

/** What the reminder text needs: cards due now, reviews done today, and the streak. */
export async function getReminderFacts(userId: string, now = new Date()): Promise<ReminderFacts> {
  const todayKey = studyDayKey(now);
  if (!isDatabaseConfigured()) {
    const store = getDemoStore();
    return {
      dueCards: store.cards.filter((c) => new Date(c.due).getTime() <= now.getTime()).length,
      reviewedToday: store.reviewLogs.filter(
        (log) => studyDayKey(new Date(log.reviewedAt)) === todayKey,
      ).length,
      streak: store.stats.streakCount,
    };
  }

  const db = getDb();
  const rl = schema.reviewLogs;
  // A local day is at most ~26h long; read a little more and keep only today's rows.
  const since = new Date(now.getTime() - 30 * 3_600_000);
  const [[due], [today], activity] = await Promise.all([
    db
      .select({ n: count() })
      .from(schema.fsrsCards)
      .where(and(eq(schema.fsrsCards.userId, userId), lte(schema.fsrsCards.due, now))),
    db
      .select({ n: count() })
      .from(rl)
      .where(
        and(
          eq(rl.userId, userId),
          gte(rl.reviewedAt, since),
          lte(rl.reviewedAt, now),
          sql`to_char(${rl.reviewedAt} at time zone 'UTC' at time zone ${STUDY_TIME_ZONE}, 'YYYY-MM-DD') = ${todayKey}`,
        ),
      ),
    getStudyActivity(db, userId, now),
  ]);
  return {
    dueCards: Number(due?.n ?? 0),
    reviewedToday: Number(today?.n ?? 0),
    streak: activity.streakCount,
  };
}

/**
 * Users whose reminder time has come today and who have not been handled yet.
 * Each one is claimed with a conditional update first, so overlapping cron runs
 * never send the same day's reminder twice.
 */
export async function claimDueReminders(now: Date, hour: number): Promise<string[]> {
  if (!isDatabaseConfigured()) return [];
  const todayKey = studyDayKey(now);
  const sr = schema.studyReminders;
  const rows = await getDb()
    .update(sr)
    .set({ lastSentDay: todayKey, updatedAt: now })
    .where(
      and(
        eq(sr.enabled, true),
        lte(sr.reminderHour, hour),
        sql`${sr.lastSentDay} is distinct from ${todayKey}`,
        // Suspended accounts get nothing.
        sql`exists (select 1 from ${schema.users} where ${schema.users.id} = ${sr.userId} and ${schema.users.accessStatus} = 'active')`,
      ),
    )
    .returning({ userId: sr.userId });
  return rows.map((r) => r.userId);
}
