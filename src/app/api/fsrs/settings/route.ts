import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser } from "@/lib/auth/session";
import {
  NEW_CARDS_PER_DAY_RANGE,
  SESSION_SIZE_RANGE,
} from "@/lib/fsrs/daily-limit";
import { getReviewSettings, saveReviewSettings } from "@/lib/fsrs/review-settings";

const patchSchema = z
  .object({
    newCardsPerDay: z
      .number()
      .int()
      .min(NEW_CARDS_PER_DAY_RANGE.min)
      .max(NEW_CARDS_PER_DAY_RANGE.max)
      .optional(),
    sessionSize: z
      .number()
      .int()
      .min(SESSION_SIZE_RANGE.min)
      .max(SESSION_SIZE_RANGE.max)
      .optional(),
  })
  .strict();

/** GET /api/fsrs/settings: the learner's daily new-card limit and session size. */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ settings: await getReviewSettings(user.id) });
}

/** PATCH /api/fsrs/settings with `{ newCardsPerDay?, sessionSize? }`. */
export async function PATCH(request: Request) {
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
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid review settings.", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  try {
    const settings = await saveReviewSettings(user.id, parsed.data);
    return NextResponse.json({ settings });
  } catch (err) {
    console.error("[api/fsrs/settings] save failed", err);
    return NextResponse.json(
      { error: "Could not save review settings. Try again in a moment." },
      { status: 500 },
    );
  }
}
