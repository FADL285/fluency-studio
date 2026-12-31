import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser } from "@/lib/auth/session";
import {
  getWeakSoundsForUser,
  practiceWeakSoundForUser,
} from "@/lib/speaking/weak-sounds";

const weakSoundPracticeSchema = z.object({
  id: z.string().trim().min(1, "Weak sound id is required."),
  score: z
    .number()
    .finite()
    .min(0, "Score must be between 0 and 100.")
    .max(100, "Score must be between 0 and 100."),
  retryAfter: z.string().nullish(),
});

/**
 * GET /api/speaking/weak-sounds
 * Returns tracked pronunciation weaknesses and drill sentences for the resolved user.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const weakSounds = await getWeakSoundsForUser(user.id);
  if (!weakSounds) {
    return NextResponse.json(
      { error: "This sound was updated. Refresh the page, then save the drill again." },
      { status: 404 },
    );
  }

  return NextResponse.json({ weakSounds }, { status: 200 });
}

/**
 * POST /api/speaking/weak-sounds
 * Records a micro-drill completion for a pronunciation weakness and returns the updated list.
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

  const parsed = weakSoundPracticeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid weak sound practice payload.",
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const weakSounds = await practiceWeakSoundForUser(
    user.id,
    parsed.data.id,
    parsed.data.score,
    parsed.data.retryAfter,
  );

  if (!weakSounds) {
    return NextResponse.json(
      { error: "This sound was updated. Refresh the page, then save the drill again." },
      { status: 404 },
    );
  }

  return NextResponse.json({ weakSounds }, { status: 200 });
}
