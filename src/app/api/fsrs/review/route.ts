import { NextResponse } from "next/server";
import { fsrsReviewRequestSchema } from "@/lib/capture/schemas";
import { resolveRequestUser } from "@/lib/auth/session";
import { reviewCardForUser } from "@/lib/fsrs/review-card";
import { previewReviewIntervals } from "@/lib/fsrs/scheduler";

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

  const { cardId, rating, durationMs, reviewedAt } = parsed.data;
  const result = await reviewCardForUser(user.id, {
    cardId,
    rating,
    durationMs,
    // The device's rating time identifies this review, so a retry of it is recognised.
    reviewedAt: reviewedAt ? new Date(reviewedAt) : undefined,
  });
  if (result.status === "not_found") {
    return NextResponse.json({ error: "FSRS card not found." }, { status: 404 });
  }

  const previewIntervals = await previewReviewIntervals(result.card, new Date());
  return NextResponse.json(
    result.status === "reviewed"
      ? { card: result.card, revlog: result.revlog, previewIntervals }
      : { card: result.card, duplicate: true, previewIntervals },
    { status: 200 },
  );
}
