import { NextResponse } from "next/server";
import { z } from "zod";
import { askAi } from "@/lib/ai/ask";
import { isGeminiConfigured } from "@/lib/ai/gemini";
import { resolveRequestUser } from "@/lib/auth/session";
import {
  detectConnectedSpeech,
  diffDictationAttempt,
} from "@/lib/media/dictation";

const dictationRequestSchema = z.object({
  targetText: z.string().trim().min(1).max(2000),
  attemptText: z.string().max(2000),
  mediaId: z.string().trim().optional(),
  segmentId: z.string().trim().optional(),
  /** The learner asked for an AI tip; checking alone never calls the AI. */
  withAiTip: z.boolean().optional(),
});

/**
 * POST /api/media/dictation
 * Computes word-aligned dictation diff, flags missed weak forms & connected speech,
 * and adds an AI ear-training tip only when the learner asks for one.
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

  const parsed = dictationRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid dictation payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { targetText, attemptText, withAiTip } = parsed.data;
  const diff = diffDictationAttempt(targetText, attemptText);
  const connectedSpeech = detectConnectedSpeech(targetText);

  let coachTipAr = diff.feedbackAr;
  let cached = false;
  const canAskAi = isGeminiConfigured() && diff.accuracyPercent < 100;
  let aiTip = false;

  if (withAiTip && canAskAi) {
    const answer = await askAi({
      task: "media_dictation_coach",
      userId: user.id,
      context: "general",
      prompt: [
        `Target English sentence: "${targetText}"`,
        `Learner heard & typed: "${attemptText}"`,
        `Missed weak forms: ${diff.missedWeakForms.join(", ") || "none"}`,
        "Give a short, encouraging 2-sentence Egyptian Arabic (العامية المصرية) ear-training tip explaining why the missed words sounded blended or reduced.",
        'Return ONLY JSON: { "coachTipAr": "..." }',
      ].join("\n"),
      shape: z.object({ coachTipAr: z.string().trim().min(1) }),
    });
    // Without an answer the rule-based feedback stays.
    if (answer.ok) {
      coachTipAr = answer.data.coachTipAr;
      cached = answer.cached;
      aiTip = true;
    }
  }

  return NextResponse.json(
    {
      diff,
      connectedSpeech,
      coachTipAr,
      cached,
      aiTip,
      canAskAi,
    },
    { status: 200 },
  );
}
