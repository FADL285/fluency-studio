import { GoogleGenAI, Modality } from "@google/genai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser } from "@/lib/auth/session";
import { LIVE_GEMINI_MODEL } from "@/lib/ai/gemini";
import { geminiApiKey } from "@/lib/ai/key";
import { coachPlanInstructions } from "@/lib/speaking/practice-plan";
import { getPersonaById } from "@/lib/speaking/store";
import type { AccentPreference } from "@/lib/types/domain";

export const runtime = "nodejs";

const tokenRequestSchema = z
  .object({
    personaId: z
      .enum(["casual_friend", "swe_interviewer", "everyday_life", "ielts_examiner"])
      .optional(),
    accent: z.enum(["US", "UK"]).optional(),
    /** The conversation the call carries on, if it has begun. */
    conversationId: z.string().uuid().optional(),
  })
  .optional();

/**
 * POST /api/live/token
 * Mints a v1alpha ephemeral token for Gemini Multimodal Live Audio when GEMINI_API_KEY is configured,
 * or cleanly returns `{ mode: 'demo_ptt', available: false, reasonAr }` in Local Demo Mode.
 */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawBody = await request.json().catch(() => ({}));
  const parsed = tokenRequestSchema.safeParse(rawBody);
  const persona = getPersonaById(parsed.success ? parsed.data?.personaId : undefined);
  const accent: AccentPreference =
    parsed.success && parsed.data?.accent
      ? parsed.data.accent
      : persona.defaultAccent;

  const apiKey = geminiApiKey();
  if (!apiKey || user.isDemoMode) {
    return NextResponse.json(
      {
        mode: "demo_ptt",
        available: false,
        reasonAr:
          "وضع الصوت المباشر (Gemini Live) متاح بعد تسجيل الدخول وتفعيل DATABASE_URL و GEMINI_API_KEY. استخدم وضع اضغط واتكلم (Push-to-Talk) أو اكتب ردك وهيرد عليك الكوتش بصوت نيتيف وتصحيح مصري فوري.",
      },
      { status: 200 },
    );
  }

  const systemInstruction = [
    persona.systemPromptHint,
    `Use natural ${accent === "UK" ? "British (UK)" : "American (US)"} English phrasing and pronunciation.`,
    "Keep each reply concise (2-4 sentences) and end with a natural follow-up question so the learner keeps speaking.",
    await coachPlanInstructions(user.id, parsed.success ? parsed.data?.conversationId : undefined),
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const expireTime = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const newSessionExpireTime = new Date(Date.now() + 2 * 60 * 1000).toISOString();

    const aiAlpha = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: "v1alpha" },
    });

    const token = await aiAlpha.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model: LIVE_GEMINI_MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction,
          },
        },
      },
    });

    if (!token.name) {
      throw new Error("Ephemeral auth token response did not include a token name.");
    }

    return NextResponse.json(
      {
        mode: "live",
        available: true,
        token: token.name,
        model: LIVE_GEMINI_MODEL,
        apiVersion: "v1alpha",
        expireTime: token.expireTime ?? expireTime,
      },
      { status: 200 },
    );
  } catch {
    return NextResponse.json(
      {
        mode: "demo_ptt",
        available: false,
        reasonAr:
          "تعذّر فتح جلسة Gemini Live دلوقتي — حوّلناك تلقائياً لوضع اضغط واتكلم (Push-to-Talk) عشان تكمل تمرينك بدون أي توقف.",
      },
      { status: 200 },
    );
  }
}
