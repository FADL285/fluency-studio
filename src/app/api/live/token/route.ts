import { GoogleGenAI, Modality } from "@google/genai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser } from "@/lib/auth/session";
import { isDatabaseConfigured } from "@/lib/db";
import { getPersonaById } from "@/lib/speaking/store";
import type { AccentPreference } from "@/lib/types/domain";

export const runtime = "nodejs";

const LIVE_VOICE_MODEL = "gemini-2.5-flash-native-audio-preview-12-2025";

const tokenRequestSchema = z
  .object({
    personaId: z
      .enum(["casual_friend", "swe_interviewer", "everyday_life", "ielts_examiner"])
      .optional(),
    accent: z.enum(["US", "UK"]).optional(),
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

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || !isDatabaseConfigured() || user.isDemoMode) {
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
  ].join(" ");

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
          model: LIVE_VOICE_MODEL,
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
        model: LIVE_VOICE_MODEL,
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
