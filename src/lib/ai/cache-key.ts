import { createHash } from "node:crypto";

/** Pure: no database, so the demo seeder can build cache keys without a cycle. */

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
