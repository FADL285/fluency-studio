import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import { courseErrorResponse } from "@/features/courses/http";
import { deleteCourseForUser, getCourseDetailForUser } from "@/features/courses/store";

type Context = { params: Promise<{ courseId: string }> };

/** GET /api/courses/[courseId] — course with its lessons. */
export async function GET(request: Request, context: Context) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { courseId } = await context.params;
  try {
    return NextResponse.json(await getCourseDetailForUser(user.id, courseId));
  } catch (error) {
    return courseErrorResponse(error);
  }
}

/** DELETE /api/courses/[courseId] — removes the course; saved words stay in Review. */
export async function DELETE(request: Request, context: Context) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { courseId } = await context.params;
  try {
    await deleteCourseForUser(user.id, courseId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return courseErrorResponse(error);
  }
}
