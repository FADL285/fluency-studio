import "server-only";
import { and, count, eq, gte } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { isMissingTableError } from "@/lib/db/errors";
import {
  DEFAULT_REVIEW_SETTINGS,
  NEW_CARD_STATE,
  newCardsLeftToday,
  normalizeReviewSettings,
  startOfDayInTimeZone,
  type ReviewSettings,
} from "@/lib/fsrs/daily-limit";

/** The learner's pacing settings; defaults when none are saved or the table is missing. */
export async function getReviewSettings(userId: string): Promise<ReviewSettings> {
  try {
    const [row] = await getDb()
      .select()
      .from(schema.reviewSettings)
      .where(eq(schema.reviewSettings.userId, userId))
      .limit(1);
    return row ? normalizeReviewSettings(row) : DEFAULT_REVIEW_SETTINGS;
  } catch (err) {
    // Before `pnpm db:push` creates the table, reviews keep working with the defaults.
    // Any other failure is rethrown so a saved lower limit is never silently replaced.
    if (isMissingTableError(err)) {
      console.warn("[review-settings] table missing, using defaults");
      return DEFAULT_REVIEW_SETTINGS;
    }
    throw err;
  }
}

export async function saveReviewSettings(
  userId: string,
  input: Partial<ReviewSettings>,
): Promise<ReviewSettings> {
  // Only the fields sent are written, in one upsert, so two saves of different fields
  // can't overwrite each other with stale values.
  const full = normalizeReviewSettings({ ...DEFAULT_REVIEW_SETTINGS, ...input });
  const changed: Partial<ReviewSettings> = {};
  if (input.newCardsPerDay !== undefined) changed.newCardsPerDay = full.newCardsPerDay;
  if (input.sessionSize !== undefined) changed.sessionSize = full.sessionSize;
  const now = new Date();
  const [row] = await getDb()
    .insert(schema.reviewSettings)
    .values({ userId, ...full, updatedAt: now })
    .onConflictDoUpdate({
      target: schema.reviewSettings.userId,
      set: { ...changed, updatedAt: now },
    })
    .returning();
  return normalizeReviewSettings(row);
}

/** New cards rated for the first time since `since` (a review log keeps the state before rating). */
async function countNewIntroducedSince(userId: string, since: Date): Promise<number> {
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
  /** New cards already started today. */
  introducedToday: number;
}

/** Settings plus how many new cards the learner may still start today. */
export async function getDailyPacing(
  userId: string,
  timeZone: string,
  now: Date = new Date(),
): Promise<DailyPacing> {
  const since = startOfDayInTimeZone(now, timeZone);
  const [settings, introducedToday] = await Promise.all([
    getReviewSettings(userId),
    countNewIntroducedSince(userId, since),
  ]);
  return {
    settings,
    newLeft: newCardsLeftToday(settings.newCardsPerDay, introducedToday),
    introducedToday,
  };
}
