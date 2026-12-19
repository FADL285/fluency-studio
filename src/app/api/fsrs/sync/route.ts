import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { fsrsSyncRequestSchema } from "@/features/capture/schemas";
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
import { reviewFsrsCard } from "@/lib/fsrs/scheduler";
import type { FsrsCardDto } from "@/lib/types/domain";

/**
 * POST /api/fsrs/sync
 * Idempotently replays queued offline FSRS reviews (accepts `{ reviews: [...] }` or a bare array).
 */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const normalizedBody = Array.isArray(rawBody)
    ? { reviews: rawBody }
    : rawBody;
  const parsed = fsrsSyncRequestSchema.safeParse(normalizedBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid offline sync payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const orderedReviews = [...parsed.data.reviews].sort(
    (a, b) => new Date(a.reviewedAt).getTime() - new Date(b.reviewedAt).getTime(),
  );

  let syncedCount = 0;
  let skippedCount = 0;
  const appliedIds: string[] = [];
  const duplicateIds: string[] = [];
  const unresolvedIds: string[] = [];
  const updatedCardMap = new Map<string, FsrsCardDto>();

  const resolveEntryId = (entry: (typeof orderedReviews)[number]) =>
    entry.id ?? `${entry.cardId}:${new Date(entry.reviewedAt).toISOString()}`;

  if (!isDatabaseConfigured()) {
    const store = getDemoStore();

    for (const entry of orderedReviews) {
      const entryId = resolveEntryId(entry);
      const idempotencyKey = `${entry.cardId}:${new Date(entry.reviewedAt).toISOString()}`;
      if (store.syncedReviewKeys.has(idempotencyKey)) {
        skippedCount += 1;
        duplicateIds.push(entryId);
        continue;
      }

      const cardIdx = store.cards.findIndex((c) => c.id === entry.cardId);
      if (cardIdx < 0) {
        skippedCount += 1;
        unresolvedIds.push(entryId);
        continue;
      }

      const reviewDate = new Date(entry.reviewedAt);
      const { nextCard, revlog } = await reviewFsrsCard(
        store.cards[cardIdx],
        entry.rating,
        reviewDate,
      );
      store.cards[cardIdx] = nextCard;
      ensureSiblingCardsInMemory(store.cards, store.vocab, nextCard, reviewDate);
      store.syncedReviewKeys.add(idempotencyKey);
      store.reviewLogs.push({
        id: entry.id ?? crypto.randomUUID(),
        cardId: nextCard.id,
        userId: user.id,
        ...revlog,
        durationMs: entry.durationMs,
      });

      updatedCardMap.set(nextCard.id, nextCard);
      appliedIds.push(entryId);
      syncedCount += 1;
    }

    return NextResponse.json(
      {
        syncedCount,
        skippedCount,
        appliedIds,
        duplicateIds,
        unresolvedIds,
        updatedCards: Array.from(updatedCardMap.values()),
      },
      { status: 200 },
    );
  }

  const db = getDb();
  const now = new Date();

  for (const entry of orderedReviews) {
    const entryId = resolveEntryId(entry);
    const reviewDate = new Date(entry.reviewedAt);

    const [existingLog] = await db
      .select({ id: schema.reviewLogs.id })
      .from(schema.reviewLogs)
      .where(
        and(
          eq(schema.reviewLogs.userId, user.id),
          eq(schema.reviewLogs.cardId, entry.cardId),
          eq(schema.reviewLogs.reviewedAt, reviewDate),
        ),
      )
      .limit(1);

    if (existingLog) {
      skippedCount += 1;
      duplicateIds.push(entryId);
      continue;
    }

    const [cardRow] = await db
      .select()
      .from(schema.fsrsCards)
      .where(
        and(
          eq(schema.fsrsCards.id, entry.cardId),
          eq(schema.fsrsCards.userId, user.id),
        ),
      )
      .limit(1);

    if (!cardRow) {
      skippedCount += 1;
      unresolvedIds.push(entryId);
      continue;
    }

    const { nextCard, revlog } = await reviewFsrsCard(
      rowToFsrsCardDto(cardRow),
      entry.rating,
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
        id: entry.id ?? crypto.randomUUID(),
        cardId: nextCard.id,
        userId: user.id,
        rating: revlog.rating,
        state: revlog.state,
        due: new Date(revlog.due),
        stability: revlog.stability,
        difficulty: revlog.difficulty,
        elapsedDays: revlog.elapsedDays,
        scheduledDays: revlog.scheduledDays,
        durationMs: entry.durationMs ?? null,
        reviewedAt: reviewDate,
        createdAt: now,
      }),
      ...(shouldEnsureSiblings(nextCard)
        ? siblingInsertStatements(db, nextCard, reviewDate)
        : []),
    ]);

    updatedCardMap.set(nextCard.id, nextCard);
    appliedIds.push(entryId);
    syncedCount += 1;
  }

  return NextResponse.json(
    {
      syncedCount,
      skippedCount,
      appliedIds,
      duplicateIds,
      unresolvedIds,
      updatedCards: Array.from(updatedCardMap.values()),
    },
    { status: 200 },
  );
}
