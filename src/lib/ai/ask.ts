import "server-only";
import { createHash } from "node:crypto";
import type { GenerateContentParameters } from "@google/genai";
import { z } from "zod";
import type { AiAttachment } from "@/lib/ai/attachment";
import {
  addsForeignLetters,
  buildAiCacheKey,
  createRuntimeAiCacheStore,
  executeWithCacheAndFallback,
  UnusableAnswerError,
  type AiCacheStore,
} from "@/lib/ai/cache";
import { FALLBACK_GEMINI_MODEL, getGeminiClient, PRIMARY_GEMINI_MODEL } from "@/lib/ai/gemini";
import { generateForTask, streamForTask, type AiTask, type StreamHandlers } from "@/lib/ai/generate";
import { buildEgyptianArabicSystemPrompt, type PromptTaskContext } from "@/lib/ai/prompts";
import { AiQuotaExceededError, aiQuotaMessage } from "@/lib/ai/quota";

export interface AiQuestion<T> {
  task: AiTask;
  /** The learner the call is for; it counts against their daily AI limit. */
  userId: string;
  /** The coach's role for this task. Leave out for plain transcription. */
  context?: PromptTaskContext;
  /** Lines added after the coach's role. */
  extraInstructions?: string;
  prompt: string;
  attachment?: AiAttachment | null;
  /** What a usable answer looks like. An answer that does not fit is never returned or cached. */
  shape: z.ZodType<T>;
  temperature?: number;
  /** Limit for each model call: a stuck primary model hands over to the fallback model. */
  timeoutMs?: number;
  /** For text that is saved: refuse an answer with letters of another script that the prompt does not have. */
  rejectForeignLetters?: boolean;
  /**
   * Reports the answer while it is written, as raw JSON. `onStart` is called for each model: what
   * an earlier one wrote is void. `timeoutMs` then limits the silence, not the whole answer.
   */
  stream?: StreamHandlers & { onStart: () => void };
  /** For a conversation or a personal document, which nobody asks about twice. */
  uncached?: boolean;
}

/** Why there is no answer: the AI is off here, the learner is over today's limit, or it failed. */
export type NoAnswerReason = "off" | "daily_limit" | "error";

export interface NoAiAnswer {
  ok: false;
  reason: NoAnswerReason;
  error: Error;
}

export type AiAnswer<T> = { ok: true; data: T; cached: boolean; model: string } | NoAiAnswer;

/** The error behind `reason: "off"`. */
export class AiUnavailableError extends Error {
  constructor() {
    super("This feature needs a Gemini API key on the server.");
    this.name = "AiUnavailableError";
  }
}

/** The JSON Schema keywords Gemini documents for `responseJsonSchema`. */
const GEMINI_SCHEMA_KEYWORDS = new Set([
  "type",
  "format",
  "description",
  "enum",
  "items",
  "minItems",
  "maxItems",
  "minimum",
  "maximum",
  "anyOf",
  "required",
]);

function keepGeminiKeywords(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(keepGeminiKeywords);
  if (node === null || typeof node !== "object") return node;
  const kept: Record<string, unknown> = {};
  for (const [keyword, value] of Object.entries(node)) {
    if (keyword === "properties") {
      // The keys here are field names, not keywords.
      kept.properties = Object.fromEntries(
        Object.entries(value as object).map(([field, schema]) => [field, keepGeminiKeywords(schema)]),
      );
    } else if (keyword === "additionalProperties" && value !== null && typeof value === "object") {
      kept.additionalProperties = keepGeminiKeywords(value);
    } else if (GEMINI_SCHEMA_KEYWORDS.has(keyword)) {
      kept[keyword] = keepGeminiKeywords(value);
    }
  }
  return kept;
}

/** The shape as Gemini accepts it, or undefined for a shape that allows anything. */
export function toGeminiSchema(shape: z.ZodType): unknown {
  // "output": a field with a default is still asked for.
  const schema = keepGeminiKeywords(z.toJSONSchema(shape, { io: "output", unrepresentable: "any" }));
  return Object.keys(schema as object).length > 0 ? schema : undefined;
}

function parseAnswer<T>(text: string, shape: z.ZodType<T>, model: string): T {
  const json = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/, "")
    .trim();
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    // The parser's own message quotes the answer, which must stay out of the logs.
    throw new UnusableAnswerError(`${model} did not answer with JSON.`);
  }
  const parsed = shape.safeParse(value);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join(".") || "(root)").join(", ");
    throw new UnusableAnswerError(`${model} answered in the wrong shape: ${fields}.`);
  }
  return parsed.data;
}

const DEFAULT_STREAM_SILENCE_MS = 20_000;

const NO_CACHE: AiCacheStore = { get: async () => null, set: async () => undefined };

/** A cache that forgets answers saved for an older shape. */
function cacheOf(task: AiTask, shape: z.ZodType): AiCacheStore {
  const store = createRuntimeAiCacheStore(task);
  return {
    ...store,
    async get(key) {
      const saved = await store.get(key);
      if (saved === null || saved === undefined) return null;
      const parsed = shape.safeParse(saved);
      return parsed.success ? parsed.data : null;
    },
  };
}

/**
 * Asks Gemini one question and returns an answer that fits `shape`, or why there is none.
 * It never throws and never makes up an answer: the caller decides what the learner gets
 * instead, and that replacement never reaches the cache.
 *
 * The cache key covers everything the model is sent, so a changed prompt is a new question.
 */
export async function askAi<T>(question: AiQuestion<T>): Promise<AiAnswer<T>> {
  const { task, prompt, shape, attachment } = question;
  try {
    const ai = getGeminiClient();
    if (!ai) return { ok: false, reason: "off", error: new AiUnavailableError() };

    const systemInstruction = [
      question.context ? buildEgyptianArabicSystemPrompt(question.context) : "",
      question.extraInstructions ?? "",
    ]
      .filter(Boolean)
      .join("\n");
    const responseJsonSchema = toGeminiSchema(shape);
    // A digest, because the shared key ignores case and spacing.
    const digest = createHash("sha256")
      .update(
        JSON.stringify([systemInstruction, prompt, responseJsonSchema, attachment?.mimeType, attachment?.base64]),
      )
      .digest("hex");

    const contents: GenerateContentParameters["contents"] = attachment
      ? [
          {
            role: "user",
            parts: [
              { inlineData: { mimeType: attachment.mimeType, data: attachment.base64 } },
              { text: prompt },
            ],
          },
        ]
      : prompt;

    const answer = await executeWithCacheAndFallback<T>({
      cacheKey: buildAiCacheKey(task, digest),
      cacheStore: question.uncached ? NO_CACHE : cacheOf(task, shape),
      task,
      primaryModel: PRIMARY_GEMINI_MODEL,
      fallbackModel: FALLBACK_GEMINI_MODEL,
      runModel: async (model) => {
        const config = {
          ...(systemInstruction ? { systemInstruction } : {}),
          responseMimeType: "application/json",
          ...(responseJsonSchema ? { responseJsonSchema } : {}),
          temperature: question.temperature ?? 0.3,
        };
        let text: string;
        if (question.stream) {
          question.stream.onStart();
          text = await streamForTask(
            ai,
            question.userId,
            task,
            { model, contents, config },
            question.stream,
            question.timeoutMs ?? DEFAULT_STREAM_SILENCE_MS,
          );
        } else {
          const response = await generateForTask(ai, question.userId, task, {
            model,
            contents,
            config: {
              ...config,
              ...(question.timeoutMs ? { abortSignal: AbortSignal.timeout(question.timeoutMs) } : {}),
            },
          });
          text = response.text ?? "";
        }
        const data = parseAnswer(text, shape, model);
        if (question.rejectForeignLetters && addsForeignLetters(JSON.stringify(data), prompt)) {
          throw new UnusableAnswerError(`${model} mixed letters of another script into its answer.`);
        }
        return data;
      },
    });
    return { ok: true, ...answer };
  } catch (cause) {
    const error = cause instanceof Error ? cause : new Error(String(cause));
    if (error instanceof AiQuotaExceededError) return { ok: false, reason: "daily_limit", error };
    console.warn(`[ai] ${task} failed:`, error.message);
    return { ok: false, reason: "error", error };
  }
}

/** The HTTP answer for a request that cannot be done without the AI. Nothing was saved. */
export function refusalFor(noAnswer: NoAiAnswer): { status: 429 | 503; error: string } {
  if (noAnswer.error instanceof AiQuotaExceededError) {
    return { status: 429, error: aiQuotaMessage(noAnswer.error) };
  }
  return {
    status: 503,
    error:
      noAnswer.reason === "off"
        ? "This needs the AI, which is not set up on this server."
        : "The AI is not answering right now. Nothing was saved; try again in a moment.",
  };
}
