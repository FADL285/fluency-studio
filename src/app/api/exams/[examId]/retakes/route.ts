import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser } from "@/lib/auth/session";
import { examErrorResponse } from "@/lib/exams/http";
import { MAX_EXAM_QUESTIONS, retakeAnswerSchema } from "@/lib/exams/schemas";
import { saveRetake } from "@/lib/exams/store";

const retakeSchema = z.object({
  id: z.uuid(),
  durationSec: z.number().nonnegative(),
  answers: z.array(retakeAnswerSchema).min(1).max(MAX_EXAM_QUESTIONS),
});

/** POST /api/exams/[examId]/retakes: saves a finished retake. Sending it again saves nothing. */
export async function POST(request: Request, context: { params: Promise<{ examId: string }> }) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = retakeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid retake." }, { status: 400 });
  try {
    await saveRetake(user.id, { ...parsed.data, examId: (await context.params).examId });
    return NextResponse.json({ saved: true }, { status: 201 });
  } catch (error) {
    return examErrorResponse(error);
  }
}
