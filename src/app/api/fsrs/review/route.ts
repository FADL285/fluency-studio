import { and, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { fsrsReviewRequestSchema } from "@/lib/capture/schemas";
import { resolveRequestUser } from "@/lib/auth/session";
import {
  getDb,
  rowToFsrsCardDto,
  schema,
} from "@/lib/db";
import { shouldEnsureSiblings } from "@/lib/fsrs/siblings";
import { siblingInsertStatements } from "@/lib/fsrs/siblings-db";
import { previewReviewIntervals, reviewFsrsCard } from "@/lib/fsrs/scheduler";

/**
 * POST /api/fsrs/review
 * Submits a review rating (`again` | `hard` | `good` | `easy`), updates the FSRS card, and logs history.
 */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = fsrsReviewRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid FSRS review payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { cardId, rating, durationMs } = parsed.data;
  const now = new Date();
  // The device's rating time identifies this review, so a retry, or the same rating queued
  // offline after a lost response, is recognised whatever the device clock says.
  const reviewDate = parsed.data.reviewedAt ? new Date(parsed.data.reviewedAt) : now;

  const db = getDb();
  const [cardRow] = await db
    .select()
    .from(schema.fsrsCards)
    .where(
      and(eq(schema.fsrsCards.id, cardId), eq(schema.fsrsCards.userId, user.id)),
    )
    .limit(1);

  if (!cardRow) {
    return NextResponse.json({ error: "FSRS card not found." }, { status: 404 });
  }

  // A retry of a review that was already saved (its response was lost): answer with the
  // card as it is, without rating it again.
  const [existingLog] = await db
    .select({ id: schema.reviewLogs.id })
    .from(schema.reviewLogs)
    .where(
      and(
        eq(schema.reviewLogs.userId, user.id),
        eq(schema.reviewLogs.cardId, cardId),
        eq(schema.reviewLogs.reviewedAt, reviewDate),
      ),
    )
    .limit(1);
  if (existingLog) {
    const card = rowToFsrsCardDto(cardRow);
    return NextResponse.json(
      { card, duplicate: true, previewIntervals: await previewReviewIntervals(card, now) },
      { status: 200 },
    );
  }

  const { nextCard, revlog } = await reviewFsrsCard(
    rowToFsrsCardDto(cardRow),
    rating,
    schedulingTime(reviewDate, now),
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
          eq(schema.fsrsCards.userId, user.id),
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
    // Another request rated this card first (a retry racing the original): report the card
    // as it is now instead of rating it again.
    const [latest] = await db
      .select()
      .from(schema.fsrsCards)
      .where(and(eq(schema.fsrsCards.id, cardId), eq(schema.fsrsCards.userId, user.id)))
      .limit(1);
    const card = rowToFsrsCardDto(latest ?? cardRow);
    return NextResponse.json(
      { card, duplicate: true, previewIntervals: await previewReviewIntervals(card, now) },
      { status: 200 },
    );
  }

  const previewIntervals = await previewReviewIntervals(nextCard, now);
  return NextResponse.json(
    {
      card: nextCard,
      revlog,
      previewIntervals,
    },
    { status: 200 },
  );
}

/**
 * FSRS schedules from the rating time, but never from a time ahead of the server: a device
 * clock that runs fast must not push the next review further out.
 */
function schedulingTime(reviewedAt: Date, now: Date): Date {
  return reviewedAt.getTime() > now.getTime() ? now : reviewedAt;
}
