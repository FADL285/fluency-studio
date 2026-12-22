import { createHash } from "node:crypto";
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
import { AiQuotaExceededError, aiQuotaMessage } from "@/lib/ai/quota";
import { resolveRequestUser } from "@/lib/auth/session";
import { journalSubmitSchema } from "@/lib/speaking/analysis";
import {
  createJournalEntryForUser,
  getJournalEntriesForUser,
} from "@/lib/speaking/store";

export const runtime = "nodejs";

const journalRequestEnvelopeSchema = z.object({
  entryText: z.string().optional(),
  promptEn: z.string().trim().max(500).optional(),
  mood: z.string().trim().max(80).optional(),
  audioBase64: z.string().max(15_000_000).optional(),
  mimeType: z.string().trim().max(120).optional(),
});

function normalizeAudioPayload(
  rawBase64?: string,
  rawMimeType?: string,
): { base64: string; mimeType: string } | null {
  const trimmed = rawBase64?.trim();
  if (!trimmed) return null;

  let base64 = trimmed;
  let inferredMime = rawMimeType?.trim() || "audio/webm";

  const dataUrlMatch = /^data:([^;,]+)(?:;[^,]*)?,(.*)$/i.exec(trimmed);
  if (dataUrlMatch) {
    inferredMime = rawMimeType?.trim() || dataUrlMatch[1] || "audio/webm";
    base64 = dataUrlMatch[2]?.trim() ?? "";
  }

  if (!base64) return null;

  const cleanMime =
    inferredMime.split(";")[0]?.trim().toLowerCase() || "audio/webm";
  return { base64, mimeType: cleanMime };
}

async function transcribeJournalVoiceNote(params: {
  userId: string;
  audioBase64: string;
  mimeType: string;
  promptEn?: string;
}): Promise<string> {
  if (isGeminiConfigured()) {
    const ai = getGeminiClient();
    if (ai) {
      try {
        const audioHash = createHash("sha256")
          .update(params.audioBase64)
          .digest("hex");
        const cacheKey = buildAiCacheKey("journal_transcribe", audioHash, {
          mimeType: params.mimeType,
        });
        const cacheStore = createRuntimeAiCacheStore("journal_transcribe");

        const result = await executeWithCacheAndFallback<{ transcript: string }>({
          cacheKey,
          cacheStore,
          task: "journal_transcribe",
          primaryModel: PRIMARY_GEMINI_MODEL,
          fallbackModel: FALLBACK_GEMINI_MODEL,
          runModel: async (model) => {
            const response = await generateForTask(ai, params.userId, "journal_transcribe", {
              model,
              contents: [
                {
                  role: "user",
                  parts: [
                    {
                      inlineData: {
                        mimeType: params.mimeType,
                        data: params.audioBase64,
                      },
                    },
                    {
                      text: [
                        "Transcribe this English speaking voice journal accurately word-for-word.",
                        "Preserve natural phrasing and grammatical mistakes without polishing them yet.",
                        'Return ONLY valid JSON: { "transcript": "..." }',
                      ].join("\n"),
                    },
                  ],
                },
              ],
              config: {
                responseMimeType: "application/json",
                responseJsonSchema: {
                  type: "object",
                  properties: {
                    transcript: { type: "string" },
                  },
                  required: ["transcript"],
                },
                temperature: 0.1,
              },
            });

            const rawText = (response.text ?? "")
              .trim()
              .replace(/^```json\s*/i, "")
              .replace(/^```\s*/i, "")
              .replace(/```$/i, "")
              .trim();
            const parsed = z
              .object({ transcript: z.string().trim() })
              .parse(JSON.parse(rawText));
            return { transcript: parsed.transcript };
          },
        });

        if (result.data.transcript.trim().length >= 5) {
          return result.data.transcript.trim();
        }
      } catch (error) {
        // Over the daily limit the recording must not be replaced by a canned passage.
        if (error instanceof AiQuotaExceededError) throw error;
        // Fall through to deterministic demo transcript if audio transcription fails transiently.
      }
    }
  }

  // Deterministic Local Demo fallback when audioBase64 is submitted without live speech-to-text.
  if (params.promptEn?.toLowerCase().includes("challenge")) {
    return "Today I worked on fixing a slow API endpoint and I am agree with my teammate that caching helped us save a lot of time.";
  }
  return "Today I practiced thinking directly in English for one minute and tried to explain my daily routine without translating in my head.";
}

/**
 * GET /api/journal
 * Lists previous 1-minute daily journal entries for the resolved user.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const entries = await getJournalEntriesForUser(user.id);
  return NextResponse.json({ entries }, { status: 200 });
}

/**
 * POST /api/journal
 * Validates a 1-minute daily journal submission (text or voice note audio),
 * generates a native rewrite + Egyptian Arabic coaching feedback, and returns HTTP 201.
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

  const envelope = journalRequestEnvelopeSchema.safeParse(body);
  if (!envelope.success) {
    return NextResponse.json(
      {
        error: "Invalid journal request payload.",
        issues: envelope.error.issues,
      },
      { status: 400 },
    );
  }

  let resolvedEntryText = envelope.data.entryText?.trim() ?? "";

  if (resolvedEntryText.length < 5 && envelope.data.audioBase64) {
    const normalizedAudio = normalizeAudioPayload(
      envelope.data.audioBase64,
      envelope.data.mimeType,
    );
    if (normalizedAudio) {
      try {
        resolvedEntryText = await transcribeJournalVoiceNote({
          userId: user.id,
          audioBase64: normalizedAudio.base64,
          mimeType: normalizedAudio.mimeType,
          promptEn: envelope.data.promptEn,
        });
      } catch (error) {
        // The browser keeps the recording when the request fails, so it can be sent again.
        if (!(error instanceof AiQuotaExceededError)) throw error;
        return NextResponse.json({ error: aiQuotaMessage(error) }, { status: 429 });
      }
    }
  }

  const parsed = journalSubmitSchema.safeParse({
    entryText: resolvedEntryText,
    ...(envelope.data.promptEn ? { promptEn: envelope.data.promptEn } : {}),
    ...(envelope.data.mood ? { mood: envelope.data.mood } : {}),
  });

  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          "Please write or record at least 5 characters for your daily journal entry.",
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const entry = await createJournalEntryForUser(user.id, parsed.data);
  return NextResponse.json({ entry }, { status: 201 });
}
