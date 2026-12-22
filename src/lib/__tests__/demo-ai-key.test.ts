import { afterEach, expect, it, vi } from "vitest";
import { geminiApiKey } from "@/lib/ai/key";
import { getGeminiClient, isGeminiConfigured } from "@/lib/ai/client";

afterEach(() => {
  vi.unstubAllEnvs();
});

it("never hands out the Gemini key in Local Demo Mode, even when it is set", () => {
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("GEMINI_API_KEY", "owner-key");

  expect(geminiApiKey()).toBeNull();
  expect(isGeminiConfigured()).toBe(false);
  expect(getGeminiClient()).toBeNull();
});

it("uses the key when a real database is configured", () => {
  vi.stubEnv("DATABASE_URL", "postgres://db.invalid/app");
  vi.stubEnv("GEMINI_API_KEY", " owner-key ");

  expect(geminiApiKey()).toBe("owner-key");
  expect(isGeminiConfigured()).toBe(true);
});
