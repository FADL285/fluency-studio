import { and, count, eq, gte } from "drizzle-orm";
import { getDb, isDatabaseConfigured, schema } from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";
import {
  DEFAULT_REVIEW_SETTINGS,
  NEW_CARD_STATE,
  newCardsLeftToday,
  normalizeReviewSettings,
  startOfDayInTimeZone,
  type ReviewSettings,
} from "@/lib/fsrs/daily-limit";

const demoSettings = globalThis as typeof globalThis & {
  __fluencyReviewSettings?: ReviewSettings;
};

/** The learner's pacing settings; defaults when none are saved or the table is missing. */
export async function getReviewSettings(userId: string): Promise<ReviewSettings> {
  if (!isDatabaseConfigured()) {
    return demoSettings.__fluencyReviewSettings ?? DEFAULT_REVIEW_SETTINGS;
  }
  try {
    const [row] = await getDb()
      .select()
      .from(schema.reviewSettings)
      .where(eq(schema.reviewSettings.userId, userId))
      .limit(1);
    return row ? normalizeReviewSettings(row) : DEFAULT_REVIEW_SETTINGS;
  } catch (err) {
    // Before `pnpm db:push` creates the table, reviews keep working with the defaults.
    console.warn("[review-settings] using defaults", err);
    return DEFAULT_REVIEW_SETTINGS;
  }
}

export async function saveReviewSettings(
  userId: string,
  input: Partial<ReviewSettings>,
): Promise<ReviewSettings> {
  const current = await getReviewSettings(userId);
  const next = normalizeReviewSettings({ ...current, ...input });
  if (!isDatabaseConfigured()) {
    demoSettings.__fluencyReviewSettings = next;
    return next;
  }
  const now = new Date();
  await getDb()
    .insert(schema.reviewSettings)
    .values({ userId, ...next, updatedAt: now })
    .onConflictDoUpdate({
      target: schema.reviewSettings.userId,
      set: { ...next, updatedAt: now },
    });
  return next;
}

/** New cards rated for the first time since `since` (a review log keeps the state before rating). */
export async function countNewIntroducedSince(userId: string, since: Date): Promise<number> {
  if (!isDatabaseConfigured()) {
    const sinceMs = since.getTime();
    return getDemoStore().reviewLogs.filter(
      (log) =>
        log.userId === userId &&
        log.state === NEW_CARD_STATE &&
        new Date(log.reviewedAt).getTime() >= sinceMs,
    ).length;
  }
  const [row] = await getDb()
    .select({ value: count() })
    .from(schema.reviewLogs)
    .where(
      and(
        eq(schema.reviewLogs.userId, userId),
        eq(schema.reviewLogs.state, NEW_CARD_STATE),
        gte(schema.reviewLogs.reviewedAt, since),
      ),
    );
  return Number(row?.value ?? 0);
}

export interface DailyPacing {
  settings: ReviewSettings;
  /** New cards still allowed today. */
  newLeft: number;
}

/** Settings plus how many new cards the learner may still start today. */
export async function getDailyPacing(
  userId: string,
  timeZone: string,
  now: Date = new Date(),
): Promise<DailyPacing> {
  const since = startOfDayInTimeZone(now, timeZone);
  const [settings, introduced] = await Promise.all([
    getReviewSettings(userId),
    countNewIntroducedSince(userId, since),
  ]);
  return { settings, newLeft: newCardsLeftToday(settings.newCardsPerDay, introduced) };
}
