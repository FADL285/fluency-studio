import { NextResponse } from "next/server";
import { z } from "zod";
import { refusalFor } from "@/lib/ai/ask";
import { readBase64Upload } from "@/lib/ai/attachment";
import { resolveRequestUser } from "@/lib/auth/session";
import { checkSound, isDrillOf } from "@/lib/speaking/sound-check";
import { getWeakSoundsForUser, practiceWeakSoundForUser } from "@/lib/speaking/weak-sounds";

export const runtime = "nodejs";

const soundCheckSchema = z.object({
  id: z.string().trim().min(1),
  said: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("words"), words: z.array(z.string()).min(1).max(6) }),
    z.object({ kind: z.literal("sentence"), sentence: z.string().min(1) }),
  ]),
  audioBase64: z.string().min(1).max(4_000_000),
  mimeType: z.string().trim().max(120).optional(),
  retryAfter: z.string().nullish(),
});

const SOUND_GONE = "This sound was updated. Refresh the page, then try again.";

/**
 * POST /api/speaking/sound-check
 * The AI listens to a sound drill, and the result is saved as practice of that sound. A recording
 * nobody could judge saves nothing and is never given a score.
 */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = soundCheckSchema.safeParse(await request.json().catch(() => null));
  const audio = parsed.success ? readBase64Upload(parsed.data.audioBase64, parsed.data.mimeType, "audio/webm") : null;
  if (!parsed.success || !audio) {
    return NextResponse.json({ error: "Invalid sound recording." }, { status: 400 });
  }

  const { id, said } = parsed.data;
  const sound = (await getWeakSoundsForUser(user.id)).find((item) => item.id === id);
  if (!sound) return NextResponse.json({ error: SOUND_GONE }, { status: 404 });
  if (!isDrillOf(sound, said)) return NextResponse.json({ error: "Invalid sound recording." }, { status: 400 });

  const check = await checkSound(user.id, sound, said, audio);
  if (!check.ok) {
    if (check.reason === "silent" || check.reason === "unclear") {
      const silent = check.reason === "silent";
      const error = silent
        ? "I couldn't hear the words. Move closer and record again."
        : "I heard you, but not clearly enough to judge. Record again, or choose how it sounded.";
      return NextResponse.json({ error, silent }, { status: 422 });
    }
    const { status, error } = refusalFor(check);
    return NextResponse.json({ error }, { status });
  }

  const weakSounds = await practiceWeakSoundForUser(user.id, id, check.data.score, parsed.data.retryAfter);
  if (!weakSounds) return NextResponse.json({ error: SOUND_GONE }, { status: 404 });
  return NextResponse.json({ check: check.data, weakSounds });
}
