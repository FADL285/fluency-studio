import "server-only";
import { geminiApiKey } from "@/lib/ai/key";
import { GoogleGenAI } from "@google/genai";

const EMBEDDING_MODEL = "gemini-embedding-001";
const EMBEDDING_DIMENSIONS = 768;
/** A save waits for its embedding, so a stuck call gives up and saves without one. */
const EMBEDDING_TIMEOUT_MS = 8_000;

/**
 * Generates a 768-dimensional semantic embedding using `gemini-embedding-001`.
 * Returns `null` gracefully in Local Demo Mode when `GEMINI_API_KEY` is unset.
 */
export async function generateEmbedding768(
  text: string,
  timeoutMs = EMBEDDING_TIMEOUT_MS,
): Promise<number[] | null> {
  const normalized = text.trim();
  if (!normalized) return null;
  return (await generateEmbeddings768([normalized], timeoutMs))?.[0] ?? null;
}

/**
 * Embeds several texts in one call, in order. Returns `null` when Gemini is
 * unavailable, slow, or answers with anything but one vector per text.
 */
export async function generateEmbeddings768(
  texts: string[],
  timeoutMs = EMBEDDING_TIMEOUT_MS,
): Promise<number[][] | null> {
  const apiKey = geminiApiKey();
  if (!apiKey || texts.length === 0) return null;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: texts,
      config: {
        outputDimensionality: EMBEDDING_DIMENSIONS,
        abortSignal: AbortSignal.timeout(timeoutMs),
      },
    });
    const vectors = (response.embeddings ?? []).map((embedding) => embedding.values ?? []);
    const complete =
      vectors.length === texts.length && vectors.every((values) => values.length === EMBEDDING_DIMENSIONS);
    return complete ? vectors : null;
  } catch {
    return null;
  }
}

/**
 * Computes cosine similarity between two equal-length embedding vectors.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}
