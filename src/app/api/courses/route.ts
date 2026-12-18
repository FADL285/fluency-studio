import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser } from "@/lib/auth/session";
import { courseErrorResponse } from "@/features/courses/http";
import { createCourseForUser, listCoursesForUser } from "@/features/courses/store";

const createCourseSchema = z.object({
  title: z.string().trim().min(1).max(120),
  provider: z.string().trim().max(120).nullable().optional(),
});

/** GET /api/courses — the learner's courses with progress counts. */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ courses: await listCoursesForUser(user.id) });
  } catch (error) {
    return courseErrorResponse(error);
  }
}

/** POST /api/courses — create a course. */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = createCourseSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Give the course a name." }, { status: 400 });
  }
  try {
    const course = await createCourseForUser(user.id, parsed.data);
    return NextResponse.json({ course }, { status: 201 });
  } catch (error) {
    return courseErrorResponse(error);
  }
}
