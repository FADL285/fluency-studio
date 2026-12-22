import { and, eq } from "drizzle-orm";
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
  const reviewDate = reviewTime(parsed.data.reviewedAt, now);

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
    reviewDate,
  );

  await db.batch([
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
        ),
      ),
    db.insert(schema.reviewLogs).values({
      id: crypto.randomUUID(),
      cardId: nextCard.id,
      userId: user.id,
      rating: revlog.rating,
      state: revlog.state,
      due: new Date(revlog.due),
      stability: revlog.stability,
      difficulty: revlog.difficulty,
      elapsedDays: revlog.elapsedDays,
      scheduledDays: revlog.scheduledDays,
      durationMs: durationMs ?? null,
      reviewedAt: new Date(revlog.reviewedAt),
      createdAt: now,
    }),
    ...(shouldEnsureSiblings(nextCard)
      ? siblingInsertStatements(db, nextCard, now)
      : []),
  ]);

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

/** Clock skew allowed between the learner's device and the server. */
const MAX_FUTURE_SKEW_MS = 2 * 60_000;
/** An online review older than this is a stale retry; it is recorded at the server's time. */
const MAX_REVIEW_AGE_MS = 24 * 60 * 60_000;

/** The device's rating time when it is plausible, otherwise the server's time. */
function reviewTime(reviewedAt: string | undefined, now: Date): Date {
  if (!reviewedAt) return now;
  const at = new Date(reviewedAt);
  const age = now.getTime() - at.getTime();
  return age < -MAX_FUTURE_SKEW_MS || age > MAX_REVIEW_AGE_MS ? now : at;
}
