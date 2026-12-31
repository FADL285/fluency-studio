import { after, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser } from "@/lib/auth/session";
import { indexImportedItems } from "@/lib/capture/bulk-capture";
import { examErrorResponse } from "@/lib/exams/http";
import { examSchema } from "@/lib/exams/schemas";
import { listExams, listLevelTests, saveExam } from "@/lib/exams/store";

/** GET /api/exams: the learner's exams, and their EF SET, IELTS and placement results. */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const [exams, levelTests] = await Promise.all([listExams(user.id), listLevelTests(user.id)]);
    return NextResponse.json({ exams, levelTests });
  } catch (error) {
    return examErrorResponse(error);
  }
}

const saveSchema = examSchema.extend({ courseId: z.string().trim().max(100).nullish() });

/** POST /api/exams: saves an exam the learner has checked. */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = saveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid exam." }, { status: 400 });
  try {
    const { cardItemIds, ...saved } = await saveExam(user.id, parsed.data);
    if (cardItemIds.length > 0) after(() => indexImportedItems(user.id, { vocabIds: cardItemIds, grammarIds: [] }));
    return NextResponse.json(saved, { status: saved.alreadySaved ? 200 : 201 });
  } catch (error) {
    return examErrorResponse(error);
  }
}
