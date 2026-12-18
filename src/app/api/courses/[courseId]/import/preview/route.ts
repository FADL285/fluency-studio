import { NextResponse } from "next/server";
import { z } from "zod";
import { AiUnavailableError, extractSessionContent } from "@/lib/ai/client";
import { resolveRequestUser } from "@/lib/auth/session";
import { MAX_SLIDE_TEXT_CHARS } from "@/lib/courses/extract";
import { courseErrorResponse } from "@/features/courses/http";
import { SlideImportError, fetchPresentationText } from "@/features/courses/import";
import { getCourseDetailForUser } from "@/features/courses/store";

export const runtime = "nodejs";
export const maxDuration = 60;

const previewSchema = z.union([
  z.object({ url: z.string().trim().min(1).max(2000) }),
  z.object({ text: z.string().trim().min(40).max(200_000) }),
]);

/**
 * POST /api/courses/[courseId]/import/preview
 * Body: { url } (Gamma / Genially link) or { text } (pasted slides).
 * Returns what the AI found in the session. Nothing is saved.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ courseId: string }> },
) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = previewSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Paste a Gamma or Genially link, or the slide text." },
      { status: 400 },
    );
  }

  const { courseId } = await context.params;
  try {
    await getCourseDetailForUser(user.id, courseId);
    const slideText =
      "url" in parsed.data
        ? await fetchPresentationText(parsed.data.url)
        : parsed.data.text.slice(0, MAX_SLIDE_TEXT_CHARS);
    const preview = await extractSessionContent({ slideText });
    if (preview.words.length === 0 && preview.grammar.length === 0) {
      return NextResponse.json(
        { error: "Didn't find vocabulary or grammar in these slides." },
        { status: 422 },
      );
    }
    return NextResponse.json({ preview });
  } catch (error) {
    if (error instanceof SlideImportError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof AiUnavailableError) {
      return NextResponse.json(
        { error: "Slide import needs the AI to be set up. Add the lesson and paste words by hand for now." },
        { status: 503 },
      );
    }
    return courseErrorResponse(error);
  }
}
