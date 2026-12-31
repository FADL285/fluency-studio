import "server-only";
import { NextResponse } from "next/server";
import { CourseNotFoundError } from "@/lib/courses/store";
import { ExamConflictError, ExamNotFoundError } from "@/lib/exams/store";

/** Maps exam store errors to JSON responses shared by the exam routes. */
export function examErrorResponse(error: unknown): NextResponse {
  if (error instanceof ExamNotFoundError || error instanceof CourseNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }
  if (error instanceof ExamConflictError) return NextResponse.json({ error: error.message }, { status: 409 });
  console.error("[exams]", error);
  return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
}
