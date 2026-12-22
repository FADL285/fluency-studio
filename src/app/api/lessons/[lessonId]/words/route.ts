import { after, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser } from "@/lib/auth/session";
import { enrichSavedWords } from "@/features/capture/bulk-capture";
import { courseErrorResponse } from "@/features/courses/http";
import { MAX_WORDS_PER_PASTE, parseWordLines } from "@/lib/courses/parse";
import { addWordsToLessonForUser } from "@/features/courses/store";

export const runtime = "nodejs";
/** Words pasted without a meaning wait for the AI, a few at a time. */
export const maxDuration = 300;
/** `after()` shares maxDuration, so the last word must start early enough to finish: two 20s model attempts and the write. */
const DETAILS_WINDOW_MS = 240_000;

const addWordsSchema = z.object({ text: z.string().max(20_000) });

/**
 * POST /api/lessons/[lessonId]/words
 * Body: { text } — one word or phrase per line, optionally "word - meaning".
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ lessonId: string }> },
) {
  const detailsDeadline = Date.now() + DETAILS_WINDOW_MS;
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = addWordsSchema.safeParse(await request.json().catch(() => null));
  const words = parsed.success ? parseWordLines(parsed.data.text) : [];
  if (words.length === 0) {
    return NextResponse.json({ error: "Paste at least one word." }, { status: 400 });
  }
  if (words.length > MAX_WORDS_PER_PASTE) {
    return NextResponse.json(
      { error: `Add up to ${MAX_WORDS_PER_PASTE} words at a time.` },
      { status: 400 },
    );
  }

  const { lessonId } = await context.params;
  try {
    const result = await addWordsToLessonForUser(user.id, lessonId, words, {
      onSavedWithoutDetails: (ids) =>
        after(() => enrichSavedWords(user.id, ids, detailsDeadline)),
    });
    return NextResponse.json({ result }, { status: 201 });
  } catch (error) {
    return courseErrorResponse(error);
  }
}
