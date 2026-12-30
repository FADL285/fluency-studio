import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser } from "@/lib/auth/session";
import { MAX_LISTENING_AGE_MS, MAX_LISTENING_SEC, MIN_LISTENING_SEC } from "@/lib/media/listening";
import { saveListening } from "@/lib/media/listening-store";

const listeningSchema = z.object({
  id: z.string().uuid(),
  mediaId: z.string().trim().min(1).max(200),
  durationSec: z.number().int().min(MIN_LISTENING_SEC).max(MAX_LISTENING_SEC),
  /** How long ago it began. Not a date, so a device with a wrong clock can't shift the day. */
  startedAgoMs: z.number().min(0).max(MAX_LISTENING_AGE_MS),
  /** Who listened. The browser may have changed account since. */
  userId: z.string().min(1),
});

/**
 * POST /api/media/listening
 * Saves the time heard so far in a Media lesson, which counts toward the daily goal.
 */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = listeningSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid listening payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { startedAgoMs, userId, ...row } = parsed.data;
  if (userId !== user.id) {
    return NextResponse.json({ error: "This listening belongs to another account." }, { status: 403 });
  }
  const createdAt = new Date(Date.now() - startedAgoMs);
  if (!(await saveListening({ ...row, userId: user.id, createdAt }))) {
    return NextResponse.json({ error: "This listening id is already in use." }, { status: 409 });
  }
  return NextResponse.json({ saved: true }, { status: 200 });
}
