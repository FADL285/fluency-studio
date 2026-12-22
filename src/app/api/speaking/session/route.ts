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
  buildFallbackSessionReport,
  extractRuleBasedSpeakingUpgrades,
  extractUserSpeechFromTranscript,
  speakingSessionReportSchema,
  type SpeakingSessionReport,
} from "@/lib/speaking/analysis";
import {
  getPersonaById,
  getSpeakingOverviewForUser,
  saveSpeakingSessionForUser,
} from "@/lib/speaking/store";
import type { SpeakingPersonaId } from "@/lib/speaking/types";
import type { AccentPreference } from "@/lib/types/domain";

export const runtime = "nodejs";

const sessionFinalizeSchema = z
  .object({
    personaId: z
      .enum(["casual_friend", "swe_interviewer", "everyday_life", "ielts_examiner"])
      .default("casual_friend"),
    mode: z
      .enum(["live", "push_to_talk", "ielts_mock", "text"])
      .default("push_to_talk"),
    accent: z.enum(["US", "UK"]).optional(),
    topic: z.string().trim().max(200).optional(),
    durationSec: z.number().min(0).max(7200).optional().default(60),
    turns: z
      .array(
        z.object({
          role: z.enum(["user", "coach"]),
          textEn: z.string().trim().min(1),
          createdAt: z.string().optional(),
        }),
      )
      .max(100)
      .optional(),
    transcript: z.string().trim().max(25_000).optional(),
  })
  .refine(
    (data) =>
      Boolean(
        (data.turns && data.turns.length > 0) || data.transcript?.trim(),
      ),
    {
      message: "Provide session 'turns' or 'transcript' to finalize.",
    },
  );

async function analyzeSessionWithGemini(params: {
  userId: string;
  userOnlyText: string;
  fullTranscript: string;
  personaId: SpeakingPersonaId;
  accent: AccentPreference;
}): Promise<SpeakingSessionReport> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const persona = getPersonaById(params.personaId);
  const cacheKey = buildAiCacheKey("speaking_session_report", params.userOnlyText, {
    personaId: params.personaId,
    accent: params.accent,
  });
  const cacheStore = createRuntimeAiCacheStore("speaking_session_report");
  const systemInstruction = buildEgyptianArabicSystemPrompt("speaking");

  const prompt = [
    `Analyze the learner's English speaking session below.`,
    `Scenario / Persona: ${persona.name} (${persona.cefrFocus})`,
    `Target Accent: ${params.accent === "UK" ? "British English (UK)" : "American English (US)"}`,
    "",
    `Full Transcript:\n${params.fullTranscript}`,
    "",
    `Learner Utterances Only:\n${params.userOnlyText}`,
    "",
    "Instructions:",
    "- Extract every grammar, vocabulary, phrasing, or pronunciation error the learner made.",
    "- For each mistake, provide 'userSentence' (what they actually said), 'correctedSentence' (how a confident native speaker would say it), 'errorType', 'severity', and 'explanationAr' in natural conversational Egyptian Arabic (العامية المصرية).",
    "- Identify up to 3 recurring pronunciation weak sounds relevant to Arabic speakers if present (e.g., '/θ/ vs /s/', '/p/ vs /b/', 'Schwa /ə/', 'Word Stress & Linking').",
    "- Estimate IELTS Band (0-9 in 0.5 increments) and CEFR level (A1-C2), plus an encouraging Egyptian Arabic summaryAr.",
  ].join("\n");

  const result = await executeWithCacheAndFallback<SpeakingSessionReport>({
    cacheKey,
    cacheStore,
    task: "speaking_session_report",
    primaryModel: PRIMARY_GEMINI_MODEL,
    fallbackModel: FALLBACK_GEMINI_MODEL,
    runModel: async (model) => {
      const response = await generateForTask(ai, params.userId, "speaking_session_report", {
        model,
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseJsonSchema: {
            type: "object",
            properties: {
              summaryAr: { type: "string" },
              estimatedBand: { type: "number", minimum: 0, maximum: 9 },
              cefrEstimate: {
                type: "string",
                enum: ["A1", "A2", "B1", "B2", "C1", "C2"],
              },
              corrections: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    userSentence: { type: "string" },
                    correctedSentence: { type: "string" },
                    errorType: {
                      type: "string",
                      enum: ["grammar", "vocab", "phrasing", "pronunciation"],
                    },
                    explanationAr: { type: "string" },
                    severity: {
                      type: "string",
                      enum: ["low", "medium", "high"],
                    },
                  },
                  required: [
                    "userSentence",
                    "correctedSentence",
                    "errorType",
                    "explanationAr",
                    "severity",
                  ],
                },
              },
              detectedWeakSounds: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    phonemeOrPattern: { type: "string" },
                    label: { type: "string" },
                    exampleWord: { type: "string" },
                    tipAr: { type: "string" },
                  },
                  required: [
                    "phonemeOrPattern",
                    "label",
                    "exampleWord",
                    "tipAr",
                  ],
                },
              },
            },
            required: [
              "summaryAr",
              "estimatedBand",
              "cefrEstimate",
              "corrections",
              "detectedWeakSounds",
            ],
          },
          temperature: 0.25,
        },
      });

      const cleaned = (response.text ?? "")
        .trim()
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/```$/i, "")
        .trim();

      return speakingSessionReportSchema.parse(JSON.parse(cleaned));
    },
  });

  // Merge any deterministic L1 rule hits that aren't already represented
  const ruleHits = extractRuleBasedSpeakingUpgrades(params.userOnlyText);
  const existingKeys = new Set(
    result.data.corrections.map((c) => c.userSentence.toLowerCase()),
  );
  const mergedCorrections = [
    ...result.data.corrections,
    ...ruleHits.filter((hit) => !existingKeys.has(hit.userSentence.toLowerCase())),
  ];

  return {
    ...result.data,
    corrections: mergedCorrections,
  };
}

/**
 * GET /api/speaking/session
 * Lists recent speaking sessions, Native Upgrade error log corrections, and weak sounds.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const overview = await getSpeakingOverviewForUser(user.id);
  return NextResponse.json(overview, { status: 200 });
}

/**
 * POST /api/speaking/session
 * Finalizes a speaking session, extracts corrections + weak sounds, persists them, and returns the report.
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

  const parsed = sessionFinalizeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid speaking session payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const persona = getPersonaById(data.personaId);
  const accent: AccentPreference = data.accent ?? persona.defaultAccent;

  const fullTranscript =
    data.transcript?.trim() ||
    (data.turns ?? [])
      .map((t) => `${t.role === "user" ? "User" : "Coach"}: ${t.textEn}`)
      .join("\n");

  const userOnlyText =
    data.turns && data.turns.some((t) => t.role === "user")
      ? data.turns
          .filter((t) => t.role === "user")
          .map((t) => t.textEn)
          .join("\n")
      : extractUserSpeechFromTranscript(fullTranscript);

  let report: SpeakingSessionReport;
  if (isGeminiConfigured() && userOnlyText.trim().length > 0) {
    try {
      report = await analyzeSessionWithGemini({
        userId: user.id,
        userOnlyText,
        fullTranscript,
        personaId: data.personaId,
        accent,
      });
    } catch {
      report = buildFallbackSessionReport({
        userOnlyText,
        personaId: data.personaId,
        accent,
      });
    }
  } else {
    report = buildFallbackSessionReport({
      userOnlyText,
      personaId: data.personaId,
      accent,
    });
  }

  const persisted = await saveSpeakingSessionForUser({
    userId: user.id,
    personaId: data.personaId,
    mode: data.mode,
    accent,
    topic: data.topic,
    transcript: fullTranscript,
    durationSec: data.durationSec,
    summaryAr: report.summaryAr,
    estimatedBand: report.estimatedBand,
    cefrEstimate: report.cefrEstimate,
    corrections: report.corrections,
    detectedWeakSounds: report.detectedWeakSounds,
  });

  return NextResponse.json(persisted, { status: 201 });
}
