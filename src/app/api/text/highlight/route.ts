import { NextResponse } from "next/server";
import { highlightActionRequestSchema } from "@/lib/capture/schemas";
import { runHighlightAction } from "@/lib/ai/client";
import { resolveRequestUser } from "@/lib/auth/session";

/**
 * POST /api/text/highlight
 * Runs an inline highlight action (`ask_ai`, `more_examples`, or `practice_now`) in Egyptian Arabic.
 */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = highlightActionRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid highlight request.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const result = await runHighlightAction({ ...parsed.data, userId: user.id });
  return NextResponse.json(result, { status: 200 });
}
