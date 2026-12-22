import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import { generateOrGetMediaQuiz, getMediaItemById } from "@/lib/media/store";

/**
 * POST /api/media/[id]/quiz
 * Generates or serves a cached Auto-Quiz (comprehension, gap-fill, vocab) with Egyptian Arabic explanations.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const mediaItem = await getMediaItemById({ userId: user.id, id });
  if (!mediaItem) {
    return NextResponse.json({ error: "Media item not found." }, { status: 404 });
  }

  const quiz = await generateOrGetMediaQuiz({ userId: user.id, mediaItem });
  return NextResponse.json(
    {
      mediaId: mediaItem.id,
      questions: quiz.questions,
      cached: quiz.cached,
      model: quiz.model,
    },
    { status: 200 },
  );
}
