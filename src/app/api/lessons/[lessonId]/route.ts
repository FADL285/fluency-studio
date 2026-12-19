import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import { courseErrorResponse } from "@/features/courses/http";
import { deleteLessonForUser, getLessonDetailForUser } from "@/features/courses/store";

type Context = { params: Promise<{ lessonId: string }> };

/** GET /api/lessons/[lessonId] — lesson with its words and grammar rules. */
export async function GET(request: Request, context: Context) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { lessonId } = await context.params;
  try {
    return NextResponse.json(await getLessonDetailForUser(user.id, lessonId));
  } catch (error) {
    return courseErrorResponse(error);
  }
}

/** DELETE /api/lessons/[lessonId] — removes the lesson; saved words stay in Review. */
export async function DELETE(request: Request, context: Context) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { lessonId } = await context.params;
  try {
    await deleteLessonForUser(user.id, lessonId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return courseErrorResponse(error);
  }
}
