import "server-only";
import { and, count, eq, gte, inArray, lte, notInArray, sql } from "drizzle-orm";
import { STUDY_TIME_ZONE, getStudyActivity, studyDayKey } from "@/lib/daily-plan/activity";
import { getDb, isDatabaseConfigured, schema } from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";
import { countReadyNow } from "@/lib/fsrs/ready-now";
import type { ReminderFacts } from "./message";

const DEFAULT_REMINDER_HOUR = 20;

export interface ReminderSettings {
  enabled: boolean;
  /** Local hour (0-23) in the study time zone. */
  hour: number;
  /** Browsers/devices that will receive the reminder. */
  devices: number;
  /** Push endpoints saved for this user, so a browser can tell whether it is enrolled. */
  endpoints: string[];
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
    const endpoints = [...state.subscriptions.keys()];
    return { enabled: state.enabled, hour: state.hour, devices: endpoints.length, endpoints };
  }
  const db = getDb();
  const [[row], devices] = await Promise.all([
    db
      .select({ enabled: schema.studyReminders.enabled, hour: schema.studyReminders.reminderHour })
      .from(schema.studyReminders)
      .where(eq(schema.studyReminders.userId, userId))
      .limit(1),
    db
      .select({ endpoint: schema.pushSubscriptions.endpoint })
      .from(schema.pushSubscriptions)
      .where(eq(schema.pushSubscriptions.userId, userId)),
  ]);
  return {
    enabled: row?.enabled ?? false,
    hour: row?.hour ?? DEFAULT_REMINDER_HOUR,
    devices: devices.length,
    endpoints: devices.map((d) => d.endpoint),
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
  // lastSentDay is kept: moving the hour never sends a second reminder on the same day.
  if (update.hour !== undefined) set.reminderHour = update.hour;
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

/** Who owns a saved endpoint, or null when nobody has it. */
export async function endpointOwner(endpoint: string): Promise<string | null> {
  if (!isDatabaseConfigured()) {
    for (const state of globalForReminders.__fluencyStudioDemoReminders?.values() ?? []) {
      const sub = state.subscriptions.get(endpoint);
      if (sub) return sub.userId;
    }
    return null;
  }
  const [row] = await getDb()
    .select({ userId: schema.pushSubscriptions.userId })
    .from(schema.pushSubscriptions)
    .where(eq(schema.pushSubscriptions.endpoint, endpoint))
    .limit(1);
  return row?.userId ?? null;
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

/**
 * Forgets one of this user's devices. When it was the last one, the reminder is switched off
 * too; other devices keep getting it.
 */
export async function removeSubscription(userId: string, endpoint: string): Promise<void> {
  if (!isDatabaseConfigured()) {
    const state = demoState(userId);
    state.subscriptions.delete(endpoint);
    if (state.subscriptions.size === 0) state.enabled = false;
    return;
  }
  const db = getDb();
  await db
    .delete(schema.pushSubscriptions)
    .where(
      and(
        eq(schema.pushSubscriptions.userId, userId),
        eq(schema.pushSubscriptions.endpoint, endpoint),
      ),
    );
  // One statement that checks and switches off together: a device enrolled a moment ago
  // (its row is saved before it turns reminders on) is never switched off by a stale count.
  await db
    .update(schema.studyReminders)
    .set({ enabled: false, updatedAt: new Date() })
    .where(
      and(
        eq(schema.studyReminders.userId, userId),
        sql`not exists (select 1 from ${schema.pushSubscriptions} where ${schema.pushSubscriptions.userId} = ${userId})`,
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

/** What the reminder text needs: cards ready now, reviews done today, and the streak. */
export async function getReminderFacts(userId: string, now = new Date()): Promise<ReminderFacts> {
  const todayKey = studyDayKey(now);
  if (!isDatabaseConfigured()) {
    const store = getDemoStore();
    return {
      dueCards: await countReadyNow(userId, STUDY_TIME_ZONE, now, "throw"),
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
  const [due, [today], activity] = await Promise.all([
    countReadyNow(userId, STUDY_TIME_ZONE, now, "throw"),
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
    dueCards: due,
    reviewedToday: Number(today?.n ?? 0),
    streak: activity.streakCount,
  };
}

/** How long a claim holds before a run that died mid-batch lets the next run retry it. */
const CLAIM_LEASE_MS = 10 * 60_000;

/** lastSentDay while a run is working on today's reminder; plain `YYYY-MM-DD` once handled. */
function pendingKey(todayKey: string): string {
  return `${todayKey}~pending`;
}

/**
 * Claims up to `limit` users whose reminder time has come today and who have not been
 * handled yet. The claim is a conditional update, so overlapping cron runs never take the
 * same user. A claim is a lease: until `finishClaim` marks the day handled, a run that died
 * (timeout, crash) leaves it to expire and the next hourly run tries again. Users left
 * unclaimed stay eligible too.
 */
export async function claimDueReminders(
  now: Date,
  hour: number,
  limit: number,
  /** Users this run already handled (and maybe gave back for a later retry). */
  exclude: string[] = [],
): Promise<string[]> {
  if (!isDatabaseConfigured()) return [];
  const todayKey = studyDayKey(now);
  const pending = pendingKey(todayKey);
  const leaseStart = new Date(now.getTime() - CLAIM_LEASE_MS);
  const sr = schema.studyReminders;
  const db = getDb();
  const eligible = and(
    eq(sr.enabled, true),
    lte(sr.reminderHour, hour),
    sql`${sr.lastSentDay} is distinct from ${todayKey}`,
    // Someone else's live claim is left alone; an expired one is taken over.
    sql`(${sr.lastSentDay} is distinct from ${pending} or ${sr.updatedAt} < ${leaseStart})`,
    // Suspended accounts get nothing.
    sql`exists (select 1 from ${schema.users} where ${schema.users.id} = ${sr.userId} and ${schema.users.accessStatus} = 'active')`,
    exclude.length > 0 ? notInArray(sr.userId, exclude) : undefined,
  );
  const batch = db
    .select({ userId: sr.userId })
    .from(sr)
    .where(eligible)
    .orderBy(sr.reminderHour, sr.userId)
    .limit(limit);
  const rows = await db
    .update(sr)
    .set({ lastSentDay: pending, updatedAt: now })
    .where(and(inArray(sr.userId, batch), eligible))
    .returning({ userId: sr.userId });
  return rows.map((r) => r.userId);
}

/**
 * Today's reminder was handled (sent, or nothing was due): no more tries today. Retried a
 * few times, since a lost write would let the claim expire and the reminder go out twice.
 */
export async function finishClaim(userId: string, now: Date): Promise<void> {
  if (!isDatabaseConfigured()) return;
  const todayKey = studyDayKey(now);
  const sr = schema.studyReminders;
  for (let attempt = 1; ; attempt++) {
    try {
      await getDb()
        .update(sr)
        .set({ lastSentDay: todayKey, updatedAt: now })
        .where(and(eq(sr.userId, userId), eq(sr.lastSentDay, pendingKey(todayKey))));
      return;
    } catch (err) {
      if (attempt >= 3) throw err;
      await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
    }
  }
}

/**
 * Whether the daily reminder already reached one of this user's devices today (Cairo day).
 * A run that takes over an expired claim checks this first, so a reminder delivered by a
 * run that died before finishing is not sent again.
 */
export async function deliveredToday(userId: string, now: Date): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  const ps = schema.pushSubscriptions;
  const since = new Date(now.getTime() - 30 * 3_600_000);
  const [row] = await getDb()
    .select({ n: count() })
    .from(ps)
    .where(
      and(
        eq(ps.userId, userId),
        gte(ps.lastSuccessAt, since),
        sql`to_char(${ps.lastSuccessAt} at time zone 'UTC' at time zone ${STUDY_TIME_ZONE}, 'YYYY-MM-DD') = ${studyDayKey(now)}`,
      ),
    );
  return Number(row?.n ?? 0) > 0;
}

/** Gives a claimed day back, so the next hourly run tries this user again. */
export async function releaseClaim(userId: string, now: Date): Promise<void> {
  if (!isDatabaseConfigured()) return;
  const sr = schema.studyReminders;
  await getDb()
    .update(sr)
    .set({ lastSentDay: null, updatedAt: now })
    .where(and(eq(sr.userId, userId), eq(sr.lastSentDay, pendingKey(studyDayKey(now)))));
}
