import "server-only";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, isDatabaseConfigured, schema } from "@/lib/db";

const DEFAULT_CACHE_MODEL =
  process.env.GEMINI_PRIMARY_MODEL?.trim() || "gemini-helium";

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value !== null && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    const keys = Object.keys(value as Record<string, unknown>).sort();
    for (const key of keys) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) {
        sorted[key] = canonicalizeValue(entry);
      }
    }
    return sorted;
  }
  if (typeof value === "string") {
    return normalizeText(value);
  }
  return value;
}

/**
 * Generates a deterministic 64-character SHA-256 hex key from a normalized task, input, and sorted params.
 */
export function buildAiCacheKey(
  task: string,
  input: string,
  params: Record<string, unknown> = {},
): string {
  const payload = JSON.stringify({
    task: normalizeText(task),
    input: normalizeText(input),
    params: canonicalizeValue(params),
  });
  return createHash("sha256").update(payload).digest("hex");
}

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
export function isRateLimitError(error: unknown): boolean {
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

/**
 * Checks AI cache before invoking `primaryModel`, transparently falling back to `fallbackModel`
 * when the primary is out of quota, overloaded or too slow, and persisting fresh results into `cacheStore`.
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
    const canFallBack = isRateLimitError(error) || isModelUnavailableError(error);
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
 * Creates an AI cache store backed by Neon Postgres (`ai_cache`) when configured,
 * or a process-wide in-memory Map in Local Demo Mode.
 */
export function createRuntimeAiCacheStore(defaultTask = "general"): AiCacheStore {
  return {
    async get(key: string) {
      if (!isDatabaseConfigured()) {
        return getMemoryAiCacheMap().get(key) ?? null;
      }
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
      if (!isDatabaseConfigured()) {
        return;
      }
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
