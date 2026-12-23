import { NextResponse } from "next/server";
import { fsrsSyncRequestSchema } from "@/lib/capture/schemas";
import { resolveRequestUser } from "@/lib/auth/session";
import { reviewCardForUser } from "@/lib/fsrs/review-card";
import type { FsrsCardDto } from "@/lib/types/domain";

/**
 * POST /api/fsrs/sync
 * Replays queued offline reviews (`{ reviews: [...] }` or a bare array), oldest first, and
 * says what happened to each. One that fails does not hold back other cards.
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

  const appliedIds: string[] = [];
  const duplicateIds: string[] = [];
  const unresolvedIds: string[] = [];
  const failedIds: string[] = [];
  const updatedCards = new Map<string, FsrsCardDto>();
  const failedCards = new Set<string>();

  for (const entry of orderedReviews) {
    const reviewedAt = new Date(entry.reviewedAt);
    const entryId = entry.id ?? `${entry.cardId}:${reviewedAt.toISOString()}`;

    // A card's reviews only make sense in order, so the later ones wait for the failed one.
    if (failedCards.has(entry.cardId)) {
      failedIds.push(entryId);
      continue;
    }

    try {
      const result = await reviewCardForUser(user.id, {
        cardId: entry.cardId,
        rating: entry.rating,
        durationMs: entry.durationMs,
        reviewedAt,
      });
      if (result.status === "reviewed") {
        appliedIds.push(entryId);
        updatedCards.set(result.card.id, result.card);
      } else if (result.status === "not_found") {
        unresolvedIds.push(entryId);
      } else {
        duplicateIds.push(entryId);
      }
    } catch (error) {
      console.error("[fsrs-sync] a queued review could not be saved:", error);
      failedCards.add(entry.cardId);
      failedIds.push(entryId);
    }
  }

  return NextResponse.json(
    {
      userId: user.id,
      syncedCount: appliedIds.length,
      skippedCount: orderedReviews.length - appliedIds.length,
      appliedIds,
      duplicateIds,
      unresolvedIds,
      failedIds,
      updatedCards: Array.from(updatedCards.values()),
    },
    { status: 200 },
  );
}
