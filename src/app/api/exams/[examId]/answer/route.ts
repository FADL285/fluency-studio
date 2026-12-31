import { NextResponse } from "next/server";
import { z } from "zod";
import { refusalFor } from "@/lib/ai/ask";
import { readBase64Upload } from "@/lib/ai/attachment";
import { resolveRequestUser } from "@/lib/auth/session";
import { checkRetakeAnswer } from "@/lib/exams/ai";
import { examErrorResponse } from "@/lib/exams/http";
import { getExamQuestion } from "@/lib/exams/store";

export const runtime = "nodejs";
export const maxDuration = 60;

const answerSchema = z.object({
  question: z.number().int().nonnegative(),
  text: z.string().trim().max(5000).optional(),
  audioBase64: z.string().max(4_000_000).optional(),
  mimeType: z.string().trim().max(120).optional(),
});

/** POST /api/exams/[examId]/answer: compares a new answer with the exam's. Saves nothing. */
export async function POST(request: Request, context: { params: Promise<{ examId: string }> }) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = answerSchema.safeParse(await request.json().catch(() => null));
  const audio = parsed.success ? readBase64Upload(parsed.data.audioBase64, parsed.data.mimeType, "audio/webm") : null;
  if (!parsed.success || (!parsed.data.text && !audio)) {
    return NextResponse.json({ error: "Say or type your answer first." }, { status: 400 });
  }

  const { question: index, text } = parsed.data;
  try {
    const question = await getExamQuestion(user.id, (await context.params).examId, index);
    if (!question) return NextResponse.json({ error: "Question not found." }, { status: 404 });

    const result = await checkRetakeAnswer(user.id, question, text ? { text } : { audio: audio! });
    if (result.ok) return NextResponse.json({ result: { ...result.data, question: index }, checked: result.checked });
    if (result.reason === "silent") {
      return NextResponse.json({ error: "I couldn't hear any words. Move closer and record again." }, { status: 422 });
    }
    const { status, error } = refusalFor(result);
    return NextResponse.json({ error }, { status });
  } catch (error) {
    return examErrorResponse(error);
  }
}
