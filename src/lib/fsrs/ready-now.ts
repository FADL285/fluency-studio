import "server-only";
import { and, eq, lte, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { NEW_CARD_STATE, countDueWithLimit } from "./daily-limit";
import { getDailyPacing } from "./review-settings";

/**
 * Cards the review queue would show right now: every due review plus only the new cards
 * today's new-card limit still allows (the same rule as GET /api/fsrs/cards).
 */
export async function countReadyNow(
  userId: string,
  timeZone: string,
  now = new Date(),
  /**
   * "reviews-only": if today's new-card count can't be read, promise only the due reviews
   * (fine for a button). "throw": let the caller retry later (the reminder must not mistake
   * a failed read for "nothing due").
   */
  onPacingError: "reviews-only" | "throw" = "reviews-only",
): Promise<number> {
  const fc = schema.fsrsCards;
  const [row] = await getDb()
    .select({
      reviews: sql<number>`count(*) filter (where ${fc.state} <> ${NEW_CARD_STATE})`,
      fresh: sql<number>`count(*) filter (where ${fc.state} = ${NEW_CARD_STATE})`,
    })
    .from(fc)
    .where(and(eq(fc.userId, userId), lte(fc.due, now)));
  const dueReviews: number = Number(row?.reviews ?? 0);
  const dueNew: number = Number(row?.fresh ?? 0);
  if (dueNew === 0) return dueReviews;
  let pacing;
  try {
    pacing = await getDailyPacing(userId, timeZone, now);
  } catch (err) {
    if (onPacingError === "throw") throw err;
    return dueReviews;
  }
  return countDueWithLimit({ dueReviews, dueNew, newLeft: pacing.newLeft }).due;
}
