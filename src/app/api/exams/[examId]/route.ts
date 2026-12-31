import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import { examErrorResponse } from "@/lib/exams/http";
import { deleteExam, getExam } from "@/lib/exams/store";

type Context = { params: Promise<{ examId: string }> };

/** GET /api/exams/[examId]: the exam with its retakes. */
export async function GET(request: Request, context: Context) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ exam: await getExam(user.id, (await context.params).examId) });
  } catch (error) {
    return examErrorResponse(error);
  }
}

/** DELETE /api/exams/[examId]: removes the exam; its review cards stay. */
export async function DELETE(request: Request, context: Context) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    await deleteExam(user.id, (await context.params).examId);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return examErrorResponse(error);
  }
}
