import "server-only";
import { GoogleGenAI } from "@google/genai";
import { geminiApiKey } from "@/lib/ai/key";

export const PRIMARY_GEMINI_MODEL =
  process.env.GEMINI_PRIMARY_MODEL?.trim() || "gemini-helium";
export const FALLBACK_GEMINI_MODEL =
  process.env.GEMINI_FALLBACK_MODEL?.trim() || "gemini-3.5-flash-lite";
export const LIVE_GEMINI_MODEL =
  process.env.GEMINI_LIVE_MODEL?.trim() || "gemini-4-live";

export function isGeminiConfigured(): boolean {
  return geminiApiKey() !== null;
}

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = geminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}
