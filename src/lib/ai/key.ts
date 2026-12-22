import "server-only";
import { isDemoMode } from "@/lib/db";

/**
 * The Gemini API key, or null when AI must not run. Local Demo Mode never calls Gemini, even
 * when GEMINI_API_KEY is set: visitors to a demo must not spend the owner's key. Every AI
 * feature then uses its deterministic fallback.
 */
export function geminiApiKey(): string | null {
  if (isDemoMode()) return null;
  return process.env.GEMINI_API_KEY?.trim() || null;
}
