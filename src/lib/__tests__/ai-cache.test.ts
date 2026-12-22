import { describe, expect, it, vi } from "vitest";
import { buildAiCacheKey, executeWithCacheAndFallback } from "@/lib/ai/cache";
import {
  FALLBACK_GEMINI_MODEL,
  LIVE_GEMINI_MODEL,
  PRIMARY_GEMINI_MODEL,
} from "@/lib/ai/client";
import { buildEgyptianArabicSystemPrompt } from "@/lib/ai/prompts";

describe("AI caching, fallback & Egyptian Arabic prompts (@/lib/ai/cache & @/lib/ai/prompts)", () => {
  describe("buildAiCacheKey", () => {
    it("returns identical 64-char SHA-256 hex strings for equivalent normalized inputs and param key orders", () => {
      const hashA = buildAiCacheKey("word_lookup", "figure out", {
        level: "B2",
        accent: "US",
      });
      const hashB = buildAiCacheKey("word_lookup", "  figure   out ", {
        accent: "US",
        level: "B2",
      });

      expect(hashA).toMatch(/^[0-9a-f]{64}$/);
      expect(hashA).toBe(hashB);
    });

    it("returns distinct hashes when task, input, or params differ", () => {
      const base = buildAiCacheKey("word_lookup", "figure out", { level: "B2" });
      const diffTask = buildAiCacheKey("highlight_action", "figure out", { level: "B2" });
      const diffInput = buildAiCacheKey("word_lookup", "give up", { level: "B2" });
      const diffParams = buildAiCacheKey("word_lookup", "figure out", { level: "C1" });

      expect(diffTask).not.toBe(base);
      expect(diffInput).not.toBe(base);
      expect(diffParams).not.toBe(base);
    });

    it.each([
      ["an overloaded model", Object.assign(new Error("The model is overloaded"), { status: 503 })],
      ["a call that ran out of time", new DOMException("The operation was aborted due to timeout", "TimeoutError")],
    ])("falls back to fallbackModel on %s", async (_label, error) => {
      const runModel = vi.fn(async (model: string) => {
        if (model === "primary") throw error;
        return { ok: true };
      });
      const result = await executeWithCacheAndFallback({
        cacheKey: "busy",
        cacheStore: { get: async () => null, set: async () => undefined },
        primaryModel: "primary",
        fallbackModel: "lite",
        runModel,
      });
      expect(result).toMatchObject({ data: { ok: true }, model: "lite" });
    });

    it("does not retry a request the model rejected", async () => {
      const runModel = vi.fn().mockRejectedValue(Object.assign(new Error("Invalid argument"), { status: 400 }));
      await expect(
        executeWithCacheAndFallback({
          cacheKey: "bad",
          cacheStore: { get: async () => null, set: async () => undefined },
          primaryModel: "primary",
          fallbackModel: "lite",
          runModel,
        }),
      ).rejects.toThrow("Invalid argument");
      expect(runModel).toHaveBeenCalledTimes(1);
    });
  });

  describe("executeWithCacheAndFallback", () => {
    const createMemoryCacheStore = () => {
      const map = new Map<string, unknown>();
      return {
        get: vi.fn(async (key: string) => map.get(key) ?? null),
        set: vi.fn(async (key: string, value: unknown) => {
          map.set(key, value);
        }),
      };
    };

    it("returns cached result without invoking runModel on cache hit", async () => {
      const cacheStore = createMemoryCacheStore();
      const cacheKey = buildAiCacheKey("word_lookup", "figure out", { level: "B2" });
      const expectedData = { term: "figure out", contextMeaningAr: "يلاقي حل" };

      const firstRunModel = vi.fn(async () => expectedData);
      const firstResult = await executeWithCacheAndFallback({
        cacheKey,
        cacheStore,
        primaryModel: "gemini-helium",
        fallbackModel: "gemini-3.5-flash-lite",
        runModel: firstRunModel,
      });

      expect(firstResult).toEqual({
        data: expectedData,
        cached: false,
        model: "gemini-helium",
      });
      expect(firstRunModel).toHaveBeenCalledTimes(1);

      const secondRunModel = vi.fn(async () => ({ term: "should-not-run" }));
      const cachedResult = await executeWithCacheAndFallback({
        cacheKey,
        cacheStore,
        primaryModel: "gemini-helium",
        fallbackModel: "gemini-3.5-flash-lite",
        runModel: secondRunModel,
      });

      expect(secondRunModel).not.toHaveBeenCalled();
      expect(cachedResult.cached).toBe(true);
      expect(cachedResult.data).toEqual(expectedData);
      expect(typeof cachedResult.model).toBe("string");
    });

    it("falls back to fallbackModel when primaryModel throws a 429 status error and caches the result", async () => {
      const cacheStore = createMemoryCacheStore();
      const cacheKey = buildAiCacheKey("word_lookup", "swamped", { level: "B2" });
      const fallbackData = { term: "swamped", contextMeaningAr: "مضغوط شغل" };

      const runModel = vi.fn(async (model: string) => {
        if (model === "gemini-helium") {
          const err = Object.assign(new Error("Too Many Requests"), { status: 429 });
          throw err;
        }
        return fallbackData;
      });

      const result = await executeWithCacheAndFallback({
        cacheKey,
        cacheStore,
        primaryModel: "gemini-helium",
        fallbackModel: "gemini-3.5-flash-lite",
        runModel,
      });

      expect(runModel).toHaveBeenNthCalledWith(1, "gemini-helium");
      expect(runModel).toHaveBeenNthCalledWith(2, "gemini-3.5-flash-lite");
      expect(result).toEqual({
        data: fallbackData,
        cached: false,
        model: "gemini-3.5-flash-lite",
      });
      expect(cacheStore.set).toHaveBeenCalledTimes(1);
    });

    it("falls back to fallbackModel when primaryModel error message contains 429", async () => {
      const cacheStore = createMemoryCacheStore();
      const cacheKey = buildAiCacheKey("word_lookup", "cut corners", { level: "B2" });
      const fallbackData = { term: "cut corners", contextMeaningAr: "بيختصر على حساب الجودة" };

      const runModel = vi.fn(async (model: string) => {
        if (model === "gemini-helium") {
          throw new Error("RESOURCE_EXHAUSTED: HTTP 429 quota exceeded");
        }
        return fallbackData;
      });

      const result = await executeWithCacheAndFallback({
        cacheKey,
        cacheStore,
        primaryModel: "gemini-helium",
        fallbackModel: "gemini-3.5-flash-lite",
        runModel,
      });

      expect(result).toEqual({
        data: fallbackData,
        cached: false,
        model: "gemini-3.5-flash-lite",
      });
    });

    it("exports current Gemini 4 / 3.5 default model constants", () => {
      expect(PRIMARY_GEMINI_MODEL).toBe("gemini-helium");
      expect(FALLBACK_GEMINI_MODEL).toBe("gemini-3.5-flash-lite");
      expect(LIVE_GEMINI_MODEL).toBe("gemini-4-live");
    });
  });

  describe("buildEgyptianArabicSystemPrompt", () => {
    it("explicitly mandates conversational Egyptian Arabic and forbids stiff Modern Standard Arabic", () => {
      const prompt = buildEgyptianArabicSystemPrompt("vocab");

      expect(typeof prompt).toBe("string");
      expect(prompt).toContain("العامية المصرية");
      expect(prompt).toContain("الفصحى");
    });
  });
});
