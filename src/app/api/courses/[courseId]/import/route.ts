import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser } from "@/lib/auth/session";
import { MAX_GRAMMAR_PER_SESSION } from "@/lib/courses/extract";
import { MAX_WORDS_PER_PASTE } from "@/lib/courses/parse";
import { courseErrorResponse } from "@/features/courses/http";
import { importSessionForUser } from "@/features/courses/import";

export const runtime = "nodejs";
export const maxDuration = 60;

const importSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    /** Set on a retry, to add the failed items to the lesson the first save created. */
    lessonId: z.string().trim().min(1).max(100).optional(),
    words: z
      .array(
        z.object({
          term: z.string().trim().min(1).max(80),
          meaningAr: z.string().trim().max(200).default(""),
          exampleEn: z.string().trim().max(300).default(""),
        }),
      )
      .max(MAX_WORDS_PER_PASTE),
    grammar: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(160),
          explanationAr: z.string().trim().min(1).max(4000),
          examples: z.array(z.string().trim().min(1).max(300)).max(6),
        }),
      )
      .max(MAX_GRAMMAR_PER_SESSION),
  })
  .refine((value) => value.words.length + value.grammar.length > 0);

/**
 * POST /api/courses/[courseId]/import
 * Body: { title, words, grammar } — the items the learner kept from the preview.
 * Creates the session as a lesson and saves everything with review cards.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ courseId: string }> },
) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = importSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Name the session and keep at least one word or rule." },
      { status: 400 },
    );
  }

  const { courseId } = await context.params;
  try {
    const result = await importSessionForUser(user.id, courseId, parsed.data);
    return NextResponse.json({ result }, { status: 201 });
  } catch (error) {
    return courseErrorResponse(error);
  }
}
