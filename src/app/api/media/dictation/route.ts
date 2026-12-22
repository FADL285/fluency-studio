import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildAiCacheKey,
  createRuntimeAiCacheStore,
  executeWithCacheAndFallback,
} from "@/lib/ai/cache";
import {
  FALLBACK_GEMINI_MODEL,
  getGeminiClient,
  isGeminiConfigured,
  PRIMARY_GEMINI_MODEL,
} from "@/lib/ai/client";
import { generateForTask } from "@/lib/ai/generate";
import { buildEgyptianArabicSystemPrompt } from "@/lib/ai/prompts";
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
    const ai = getGeminiClient();
    if (ai) {
      const cacheKey = buildAiCacheKey("media_dictation_coach", targetText, {
        attemptText,
        missedWeakForms: diff.missedWeakForms,
      });
      const cacheStore = createRuntimeAiCacheStore("media_dictation_coach");

      try {
        const result = await executeWithCacheAndFallback<{ coachTipAr: string }>({
          cacheKey,
          cacheStore,
          task: "media_dictation_coach",
          primaryModel: PRIMARY_GEMINI_MODEL,
          fallbackModel: FALLBACK_GEMINI_MODEL,
          runModel: async (model) => {
            const prompt = [
              `Target English sentence: "${targetText}"`,
              `Learner heard & typed: "${attemptText}"`,
              `Missed weak forms: ${diff.missedWeakForms.join(", ") || "none"}`,
              "Give a short, encouraging 2-sentence Egyptian Arabic (العامية المصرية) ear-training tip explaining why the missed words sounded blended or reduced.",
              'Return ONLY JSON: { "coachTipAr": "..." }',
            ].join("\n");

            const response = await generateForTask(ai, user.id, "media_dictation_coach", {
              model,
              contents: prompt,
              config: {
                systemInstruction: buildEgyptianArabicSystemPrompt("general"),
                responseMimeType: "application/json",
                temperature: 0.3,
              },
            });

            const raw = (response.text ?? "")
              .trim()
              .replace(/^```json\s*/i, "")
              .replace(/^```\s*/i, "")
              .replace(/```$/i, "")
              .trim();
            return JSON.parse(raw) as { coachTipAr: string };
          },
        });
        if (result.data?.coachTipAr) {
          coachTipAr = result.data.coachTipAr;
          cached = result.cached;
          aiTip = true;
        }
      } catch {
        // Keep deterministic Egyptian Arabic feedback on transient errors.
      }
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
