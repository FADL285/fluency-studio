import "server-only";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { buildAiCacheKey } from "@/lib/ai/cache-key";

export { buildAiCacheKey };

const DEFAULT_CACHE_MODEL =
  process.env.GEMINI_PRIMARY_MODEL?.trim() || "gemini-helium";

export interface AiCacheStore {
  get(key: string): Promise<unknown | null>;
  set(
    key: string,
    value: unknown,
    meta?: { task?: string; model?: string },
  ): Promise<void>;
}

export interface ExecuteWithCacheAndFallbackOptions<T> {
  cacheKey: string;
  cacheStore: AiCacheStore;
  primaryModel: string;
  fallbackModel: string;
  runModel: (model: string) => Promise<T>;
  task?: string;
}

export interface ExecuteWithCacheAndFallbackResult<T> {
  data: T;
  cached: boolean;
  model: string;
}

/**
 * Detects HTTP 429 / RESOURCE_EXHAUSTED / quota errors so we can immediately retry on the lite model.
 */
function isRateLimitError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return typeof error === "string" && /429|resource_exhausted/i.test(error);
  }
  const errObj = error as {
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
    message?: unknown;
  };
  if (errObj.status === 429 || errObj.statusCode === 429 || errObj.code === 429) {
    return true;
  }
  const msg = typeof errObj.message === "string" ? errObj.message : "";
  return /\b429\b|RESOURCE_EXHAUSTED|too many requests|rate.?limit|quota/i.test(
    msg,
  );
}

/** Detects a model that is overloaded (500/503/504) or that ran out of its time limit. */
function isModelUnavailableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { status, name, message } = error as { status?: unknown; name?: unknown; message?: unknown };
  if (status === 500 || status === 503 || status === 504) return true;
  if (name === "TimeoutError" || name === "AbortError") return true;
  return typeof message === "string" && /UNAVAILABLE|overloaded|DEADLINE_EXCEEDED|aborted|timed? ?out/i.test(message);
}

/** An answer that must not be shown or saved: not the asked shape, or Arabic with stray Chinese letters in it. */
export class UnusableAnswerError extends Error {}

/** Letters of a script that belongs in neither English, Arabic nor IPA (which borrows Greek letters). */
const FOREIGN_LETTER =
  /[^\P{L}\p{Script=Latin}\p{Script=Arabic}\p{Script=Greek}\p{Script=Common}\p{Script=Inherited}]/gu;

/** Whether the answer has foreign letters that the prompt, which quotes the learner's sentence, does not. */
export function addsForeignLetters(answer: string, prompt: string): boolean {
  return (answer.match(FOREIGN_LETTER) ?? []).some((letter) => !prompt.includes(letter));
}

/**
 * Checks AI cache before invoking `primaryModel`, transparently falling back to `fallbackModel`
 * when the primary is out of quota, overloaded, too slow or gave an unusable answer, and persisting fresh results into `cacheStore`.
 */
export async function executeWithCacheAndFallback<T>({
  cacheKey,
  cacheStore,
  primaryModel,
  fallbackModel,
  runModel,
  task,
}: ExecuteWithCacheAndFallbackOptions<T>): Promise<
  ExecuteWithCacheAndFallbackResult<T>
> {
  const cached = await cacheStore.get(cacheKey);
  if (cached !== null && cached !== undefined) {
    return {
      data: cached as T,
      cached: true,
      model: primaryModel,
    };
  }

  let selectedModel = primaryModel;
  let data: T;

  try {
    data = await runModel(primaryModel);
  } catch (error) {
    const canFallBack =
      isRateLimitError(error) || isModelUnavailableError(error) || error instanceof UnusableAnswerError;
    if (!canFallBack || fallbackModel === primaryModel) {
      throw error;
    }
    selectedModel = fallbackModel;
    data = await runModel(fallbackModel);
  }

  await cacheStore.set(cacheKey, data, { task, model: selectedModel });

  return {
    data,
    cached: false,
    model: selectedModel,
  };
}

const globalForAiCache = globalThis as typeof globalThis & {
  __fluencyStudioMemoryAiCache?: Map<string, unknown>;
};

function getMemoryAiCacheMap(): Map<string, unknown> {
  if (!globalForAiCache.__fluencyStudioMemoryAiCache) {
    globalForAiCache.__fluencyStudioMemoryAiCache = new Map();
  }
  return globalForAiCache.__fluencyStudioMemoryAiCache;
}

/**
 * The value this process last wrote for a cache key, without touching the database.
 * Callers that batch their own database reads use it when that read fails.
 */
export function readMemoryAiCache(key: string): unknown | null {
  return getMemoryAiCacheMap().get(key) ?? null;
}

/**
 * Creates an AI cache store backed by Postgres (`ai_cache`). Writes also land in a
 * process-wide Map, which answers reads when the database cannot.
 */
export function createRuntimeAiCacheStore(defaultTask = "general"): AiCacheStore {
  return {
    async get(key: string) {
      try {
        const db = getDb();
        const rows = await db
          .select()
          .from(schema.aiCache)
          .where(eq(schema.aiCache.cacheKey, key))
          .limit(1);
        const row = rows[0];
        if (!row) return null;
        if (row.expiresAt && row.expiresAt.getTime() < Date.now()) {
          return null;
        }
        return row.response;
      } catch {
        return getMemoryAiCacheMap().get(key) ?? null;
      }
    },

    async set(key: string, value: unknown, meta?: { task?: string; model?: string }) {
      getMemoryAiCacheMap().set(key, value);
      try {
        const db = getDb();
        const now = new Date();
        await db
          .insert(schema.aiCache)
          .values({
            id: crypto.randomUUID(),
            cacheKey: key,
            task: meta?.task ?? defaultTask,
            model: meta?.model ?? DEFAULT_CACHE_MODEL,
            response: value,
            hitCount: 0,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: schema.aiCache.cacheKey,
            set: {
              model: meta?.model ?? DEFAULT_CACHE_MODEL,
              response: value,
              updatedAt: now,
            },
          });
      } catch {
        // Keep response usable even if cache write fails transiently.
      }
    },
  };
}
