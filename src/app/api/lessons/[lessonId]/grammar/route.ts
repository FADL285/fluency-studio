import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser } from "@/lib/auth/session";
import { courseErrorResponse } from "@/features/courses/http";
import { parseExampleLines } from "@/lib/courses/parse";
import { addGrammarToLessonForUser } from "@/features/courses/store";

const addGrammarSchema = z.object({
  title: z.string().trim().min(1).max(160),
  explanation: z.string().trim().min(1).max(4_000),
  examples: z.string().max(4_000).optional().default(""),
});

/**
 * POST /api/lessons/[lessonId]/grammar
 * Body: { title, explanation, examples } — examples are one sentence per line.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ lessonId: string }> },
) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = addGrammarSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Add the rule name and a short explanation." },
      { status: 400 },
    );
  }

  const { lessonId } = await context.params;
  try {
    const note = await addGrammarToLessonForUser(user.id, lessonId, {
      title: parsed.data.title,
      explanation: parsed.data.explanation,
      examples: parseExampleLines(parsed.data.examples),
    });
    return NextResponse.json({ note }, { status: 201 });
  } catch (error) {
    return courseErrorResponse(error);
  }
}
