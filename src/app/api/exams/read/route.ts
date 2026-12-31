import { NextResponse } from "next/server";
import { z } from "zod";
import { refusalFor } from "@/lib/ai/ask";
import type { AiAttachment } from "@/lib/ai/attachment";
import { resolveRequestUser } from "@/lib/auth/session";
import { isImportFileType } from "@/lib/courses/extract";
import { studyDayKey } from "@/lib/daily-plan/study-day";
import { MAX_EXAM_TEXT_CHARS, readExam } from "@/lib/exams/ai";
import { examSchema } from "@/lib/exams/schemas";
import { BodyTooLargeError, readLimitedBody, readLimitedJson } from "@/lib/http/limited-body";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const MAX_BODY_BYTES = MAX_UPLOAD_BYTES + 64 * 1024;
const TOO_BIG = "That file is bigger than 4 MB. Upload part of it, or paste the text.";

const textSchema = z.object({ text: z.string().trim().min(40).max(MAX_EXAM_TEXT_CHARS) });

/** What to read, or why it can't be read. */
async function readSource(request: Request): Promise<{ text: string } | { file: AiAttachment } | { error: string }> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.includes("multipart/form-data")) {
    const parsed = textSchema.safeParse(await readLimitedJson(request, MAX_BODY_BYTES));
    return parsed.success
      ? parsed.data
      : { error: `Paste the whole exam: its questions and your answers, up to ${MAX_EXAM_TEXT_CHARS / 1000},000 letters.` };
  }
  const body = await readLimitedBody(request, MAX_BODY_BYTES);
  const form = await new Response(body, { headers: { "content-type": contentType } }).formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0 || !isImportFileType(file.type)) {
    return { error: "Choose a PDF or a photo (PNG, JPG, WebP)." };
  }
  if (file.size > MAX_UPLOAD_BYTES) throw new BodyTooLargeError();
  return { file: { mimeType: file.type, base64: Buffer.from(await file.arrayBuffer()).toString("base64") } };
}

/** POST /api/exams/read: finds the exam in a text, PDF or photo for the learner to check. Saves nothing. */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const source = await readSource(request);
    if ("error" in source) return NextResponse.json(source, { status: 400 });
    const answer = await readExam(user.id, source);
    if (!answer.ok) {
      const { status, error } = refusalFor(answer);
      return NextResponse.json({ error }, { status });
    }
    const { isExam, exam } = answer.data;
    const takenOn = z.iso.date().safeParse(exam.takenOn);
    const found = examSchema.safeParse({
      ...exam,
      title: exam.title || "My exam",
      takenOn: takenOn.success ? takenOn.data : studyDayKey(new Date()),
    });
    if (!isExam || !found.success) {
      return NextResponse.json({ error: "I couldn't find exam questions in this. Add the questions and your answers." }, { status: 422 });
    }
    return NextResponse.json({ exam: found.data });
  } catch (error) {
    if (error instanceof BodyTooLargeError) return NextResponse.json({ error: TOO_BIG }, { status: 413 });
    console.error("[exams] reading failed", error);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
