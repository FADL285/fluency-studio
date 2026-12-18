import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser } from "@/lib/auth/session";
import { courseErrorResponse } from "@/features/courses/http";
import { createLessonForUser } from "@/features/courses/store";

const createLessonSchema = z.object({ title: z.string().trim().min(1).max(160) });

/** POST /api/courses/[courseId]/lessons — add a lesson at the end of the course. */
export async function POST(
  request: Request,
  context: { params: Promise<{ courseId: string }> },
) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = createLessonSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Give the lesson a name." }, { status: 400 });
  }
  const { courseId } = await context.params;
  try {
    const lesson = await createLessonForUser(user.id, courseId, parsed.data.title);
    return NextResponse.json({ lesson }, { status: 201 });
  } catch (error) {
    return courseErrorResponse(error);
  }
}
