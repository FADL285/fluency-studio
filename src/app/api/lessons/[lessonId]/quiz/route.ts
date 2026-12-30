import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser } from "@/lib/auth/session";
import { courseErrorResponse } from "@/lib/courses/http";
import { QuizConflictError, saveLessonQuiz } from "@/lib/courses/quiz-store";

/** A page can stay open for weeks with a result that wasn't saved. Past a year the time is a mistake. */
const MAX_RESULT_AGE_MS = 365 * 86_400_000;

const quizResultSchema = z
  .object({
    id: z.string().uuid(),
    correct: z.number().int().nonnegative(),
    total: z.number().int().positive().max(50),
    durationSec: z.number().nonnegative(),
    /** How long ago it ended, when an earlier save failed. */
    finishedAgoMs: z.number().min(0).max(MAX_RESULT_AGE_MS).default(0),
    missed: z
      .array(z.object({ itemType: z.enum(["vocab", "grammar"]), itemId: z.string().min(1).max(100) }))
      .max(50),
  })
  .refine(({ correct, total }) => correct <= total);

/** POST /api/lessons/[lessonId]/quiz: saves a finished quiz; what was missed comes back sooner in Review. */
export async function POST(request: Request, context: { params: Promise<{ lessonId: string }> }) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = quizResultSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid quiz result." }, { status: 400 });

  const { lessonId } = await context.params;
  try {
    const { finishedAgoMs, ...result } = parsed.data;
    await saveLessonQuiz(user.id, { ...result, lessonId, finishedAt: new Date(Date.now() - finishedAgoMs) });
    return NextResponse.json({ saved: true }, { status: 201 });
  } catch (error) {
    if (error instanceof QuizConflictError) return NextResponse.json({ error: error.message }, { status: 409 });
    return courseErrorResponse(error);
  }
}
