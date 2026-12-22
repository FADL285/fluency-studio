import "server-only";
import { NextResponse } from "next/server";
import { CourseNotFoundError } from "@/lib/courses/store";

/** Maps course store errors to JSON responses shared by the course routes. */
export function courseErrorResponse(error: unknown): NextResponse {
  if (error instanceof CourseNotFoundError) {
    return NextResponse.json(
      { error: error.message },
      { status: 404 },
    );
  }
  console.error("[courses]", error);
  return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
}
