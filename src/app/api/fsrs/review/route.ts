import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { fsrsReviewRequestSchema } from "@/features/capture/schemas";
import { resolveRequestUser } from "@/lib/auth/session";
import {
  getDb,
  isDatabaseConfigured,
  rowToFsrsCardDto,
  schema,
} from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";
import { ensureSiblingCardsInMemory, shouldEnsureSiblings } from "@/lib/fsrs/siblings";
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

  if (!isDatabaseConfigured()) {
    const store = getDemoStore();
    const cardIdx = store.cards.findIndex((c) => c.id === cardId);
    if (cardIdx < 0) {
      return NextResponse.json({ error: "FSRS card not found." }, { status: 404 });
    }

    const currentCard = store.cards[cardIdx];
    const { nextCard, revlog } = await reviewFsrsCard(currentCard, rating, now);
    store.cards[cardIdx] = nextCard;
    ensureSiblingCardsInMemory(store.cards, store.vocab, nextCard, now);

    const logId = crypto.randomUUID();
    store.reviewLogs.push({
      id: logId,
      cardId: nextCard.id,
      userId: user.id,
      ...revlog,
      durationMs,
    });
    store.syncedReviewKeys.add(`${nextCard.id}:${revlog.reviewedAt}`);
    store.stats.weeklyMinutes += Math.max(
      1,
      Math.round((durationMs ?? 20_000) / 60_000),
    );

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

  const { nextCard, revlog } = await reviewFsrsCard(
    rowToFsrsCardDto(cardRow),
    rating,
    now,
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
