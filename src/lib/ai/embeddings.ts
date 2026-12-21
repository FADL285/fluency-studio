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
): Promise<number[] | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const normalized = text.trim();
  if (!apiKey || !normalized) {
    return null;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: normalized,
      config: {
        outputDimensionality: EMBEDDING_DIMENSIONS,
        abortSignal: AbortSignal.timeout(EMBEDDING_TIMEOUT_MS),
      },
    });
    const values = response.embeddings?.[0]?.values;
    if (!values || values.length !== EMBEDDING_DIMENSIONS) {
      return null;
    }
    return values;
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
