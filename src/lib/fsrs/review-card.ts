import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { Rating } from "ts-fsrs";
import { getDb, rowToFsrsCardDto, schema } from "@/lib/db";
import { reviewFsrsCard } from "@/lib/fsrs/scheduler";
import { shouldEnsureSiblings } from "@/lib/fsrs/siblings";
import { siblingInsertStatements } from "@/lib/fsrs/siblings-db";
import type { FsrsCardDto, FsrsRatingKey } from "@/lib/types/domain";

interface CardReview {
  cardId: string;
  rating: FsrsRatingKey;
  durationMs?: number;
  /** When the learner rated the card, if the caller knows; it identifies a repeated request. */
  reviewedAt?: Date;
  /**
   * For callers that can't send `reviewedAt`: how many reviews the card had when the learner
   * was asked. A repeated request finds one more and is a duplicate, however late it arrives.
   */
  expectedReps?: number;
  /** Leave a card that isn't due alone, unless it was just forgotten and is being tried again. */
  onlyIfDue?: boolean;
}

type CardReviewResult =
  | { status: "reviewed"; card: FsrsCardDto; revlog: Awaited<ReturnType<typeof reviewFsrsCard>>["revlog"] }
  /** Already saved: this rating or, if it carries no time of its own, one racing it. `card` is as it is now. */
  | { status: "duplicate"; card: FsrsCardDto }
  | { status: "not_due"; card: FsrsCardDto }
  | { status: "not_found" };

/** How often a rating may lose the race for its card to other ratings before giving up. */
const MAX_ATTEMPTS = 4;

/**
 * Rates one of the learner's cards: schedules its next review and logs this one, exactly once.
 * The only way to record a review, whether it was made online, offline or by an assistant.
 */
export async function reviewCardForUser(userId: string, review: CardReview): Promise<CardReviewResult> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const result = await tryReview(userId, review);
    if (result.status !== "lost_race") return result;
    // Without its own time this rating can't be told from the one that got in first.
    if (!review.reviewedAt) return { status: "duplicate", card: result.card };
    // With one, look again: it is either the saved rating or another one the card still needs.
  }
  throw new Error("The card kept changing while this review was being saved.");
}

async function tryReview(
  userId: string,
  review: CardReview,
): Promise<CardReviewResult | { status: "lost_race"; card: FsrsCardDto }> {
  const { cardId, rating, durationMs } = review;
  const now = new Date();
  // The device's rating time identifies this review, so a retry, or the same rating queued
  // offline after a lost response, is recognised whatever the device clock says.
  const reviewDate = review.reviewedAt ?? now;

  const db = getDb();
  const [cardRow] = await db
    .select()
    .from(schema.fsrsCards)
    .where(
      and(eq(schema.fsrsCards.id, cardId), eq(schema.fsrsCards.userId, userId)),
    )
    .limit(1);

  if (!cardRow) {
    return { status: "not_found" };
  }

  // A retry of a review that was already saved (its response was lost): answer with the
  // card as it is, without rating it again.
  const [existingLog] = await db
    .select({ id: schema.reviewLogs.id })
    .from(schema.reviewLogs)
    .where(
      and(
        eq(schema.reviewLogs.userId, userId),
        eq(schema.reviewLogs.cardId, cardId),
        eq(schema.reviewLogs.reviewedAt, reviewDate),
      ),
    )
    .limit(1);
  if (existingLog) {
    const card = rowToFsrsCardDto(cardRow);
    return { status: "duplicate", card };
  }

  if (review.expectedReps !== undefined && review.expectedReps !== cardRow.reps) {
    return { status: "duplicate", card: rowToFsrsCardDto(cardRow) };
  }
  if (
    review.onlyIfDue &&
    cardRow.due.getTime() > now.getTime() &&
    !(await wasForgottenLast(userId, cardId))
  ) {
    return { status: "not_due", card: rowToFsrsCardDto(cardRow) };
  }

  const { nextCard, revlog } = await reviewFsrsCard(
    rowToFsrsCardDto(cardRow),
    rating,
    schedulingTime(reviewDate, cardRow.lastReview, now),
  );

  // One statement: the card update applies only to the card as it was read, and the log is
  // written from that update's result, so two requests for one rating can't both get through.
  const updatedCard = db.$with("updated_card").as(
    db
      .update(schema.fsrsCards)
      .set({
        state: nextCard.state,
        due: new Date(nextCard.due),
        stability: nextCard.stability,
        difficulty: nextCard.difficulty,
        elapsedDays: nextCard.elapsedDays,
        scheduledDays: nextCard.scheduledDays,
        reps: nextCard.reps,
        lapses: nextCard.lapses,
        lastReview: nextCard.lastReview ? new Date(nextCard.lastReview) : null,
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.fsrsCards.id, nextCard.id),
          eq(schema.fsrsCards.userId, userId),
          // Every rating adds one to reps, so this matches only the card as it was read.
          eq(schema.fsrsCards.reps, cardRow.reps),
        ),
      )
      .returning({ id: schema.fsrsCards.id, userId: schema.fsrsCards.userId }),
  );

  const [updated] = await db.batch([
    db
      .with(updatedCard)
      .insert(schema.reviewLogs)
      .select((qb) =>
        qb
          .select({
            id: sql`${crypto.randomUUID()}`.as("id"),
            cardId: updatedCard.id,
            userId: updatedCard.userId,
            rating: sql`${revlog.rating}::integer`.as("rating"),
            state: sql`${revlog.state}::integer`.as("state"),
            due: sql`${new Date(revlog.due).toISOString()}::timestamp`.as("due"),
            stability: sql`${revlog.stability}::double precision`.as("stability"),
            difficulty: sql`${revlog.difficulty}::double precision`.as("difficulty"),
            elapsedDays: sql`${revlog.elapsedDays}::integer`.as("elapsed_days"),
            scheduledDays: sql`${revlog.scheduledDays}::integer`.as("scheduled_days"),
            durationMs: sql`${durationMs ?? null}::integer`.as("duration_ms"),
            reviewedAt: sql`${reviewDate.toISOString()}::timestamp`.as("reviewed_at"),
            createdAt: sql`${now.toISOString()}::timestamp`.as("created_at"),
          })
          .from(updatedCard),
      )
      .returning({ id: schema.reviewLogs.id }),
    ...(shouldEnsureSiblings(nextCard)
      ? siblingInsertStatements(db, nextCard, now)
      : []),
  ]);

  if (updated.length === 0) {
    // Another request rated this card since it was read.
    const [latest] = await db
      .select()
      .from(schema.fsrsCards)
      .where(and(eq(schema.fsrsCards.id, cardId), eq(schema.fsrsCards.userId, userId)))
      .limit(1);
    return { status: "lost_race", card: rowToFsrsCardDto(latest ?? cardRow) };
  }

  return { status: "reviewed", card: nextCard, revlog };
}

/**
 * Whether the card's latest answer was Again, so the learner should try it again in this session.
 * Latest by the server's clock: a device's rating time can be ahead.
 */
export async function wasForgottenLast(userId: string, cardId: string): Promise<boolean> {
  const [last] = await getDb()
    .select({ rating: schema.reviewLogs.rating })
    .from(schema.reviewLogs)
    .where(and(eq(schema.reviewLogs.userId, userId), eq(schema.reviewLogs.cardId, cardId)))
    .orderBy(desc(schema.reviewLogs.createdAt), desc(schema.reviewLogs.reviewedAt))
    .limit(1);
  return last?.rating === Rating.Again;
}

/**
 * FSRS schedules from the rating time, with two limits. A device clock that runs fast must not
 * push the next review further out. And FSRS rejects a rating older than the card's last one,
 * which a queued review is when another device has rated the card since.
 */
function schedulingTime(reviewedAt: Date, lastReview: Date | null, now: Date): Date {
  const notAhead = Math.min(reviewedAt.getTime(), now.getTime());
  return new Date(Math.max(notAhead, lastReview?.getTime() ?? 0));
}
