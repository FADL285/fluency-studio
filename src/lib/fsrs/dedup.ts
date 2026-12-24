import type {
  CefrLevel,
  RegisterType,
  SourceContext,
  VocabExample,
  VocabItemDto,
  VocabMeaning,
  VocabType,
} from "@/lib/types/domain";
import { hasSavedMeaning, withoutPlaceholders } from "@/lib/ai/placeholder";
import { inferVocabType, refineVocabType } from "@/lib/utils";

/**
 * Normalizes an English word or phrase into a canonical deduplication lemma:
 * trims surrounding whitespace/punctuation, lowercases, and collapses internal whitespace,
 * while preserving internal hyphens (e.g., "cut-to-the-chase").
 */
export function normalizeLemma(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
    .trim();
}

export interface IncomingVocabPayload {
  id?: string;
  term: string;
  /** What the learner typed, when `term` is the dictionary form of it. A word saved under either is the same word. */
  typedTerm?: string;
  type?: VocabType;
  register?: RegisterType | null;
  region?: "US" | "UK" | "Both";
  ipa?: string | null;
  primaryMeaningAr: string;
  allMeanings?: VocabMeaning[];
  nuanceAr?: string | null;
  mnemonicAr?: string | null;
  examples?: VocabExample[];
  cefrLevel?: CefrLevel | null;
  tags?: string[];
  sourceType: string;
  sourceUrl?: string | null;
  contextSentence?: string;
  timestampSec?: number;
}

export interface MergeOrCreateVocabParams {
  existingItems: VocabItemDto[];
  incoming: IncomingVocabPayload;
  userId: string;
  now?: Date;
}

export interface MergeOrCreateVocabResult {
  status: "created" | "deduplicated";
  item: VocabItemDto;
  /**
   * For an existing word, the explanation fields this capture filled in. Write only these:
   * writing the others back could undo an explanation saved since the word was read.
   */
  filled: Partial<ExplanationFields>;
  toastMessage: string;
}

type ExplanationFields = Pick<
  VocabItemDto,
  "term" | "normalizedLemma" | "type" | "ipa" | "cefrLevel" | "primaryMeaningAr" | "nuanceAr" | "allMeanings" | "examples"
>;

function buildSourceContext(
  incoming: IncomingVocabPayload,
  now: Date,
): SourceContext | null {
  const sentence = incoming.contextSentence?.trim();
  if (!sentence) return null;

  return {
    sentence,
    sourceType: incoming.sourceType,
    ...(incoming.sourceUrl ? { sourceUrl: incoming.sourceUrl } : {}),
    ...(incoming.timestampSec !== undefined
      ? { timestampSec: incoming.timestampSec }
      : {}),
    capturedAt: now.toISOString(),
  };
}

function mergeUniqueStrings(existing: string[], incoming: string[] = []): string[] {
  const seen = new Set(existing.map((s) => s.trim().toLowerCase()));
  const merged = [...existing];
  for (const tag of incoming) {
    const trimmed = tag.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(trimmed);
    }
  }
  return merged;
}

/** Saved examples first, then new ones whose English sentence is not already there. */
export function mergeExamples(saved: VocabExample[], incoming: VocabExample[]): VocabExample[] {
  const seen = new Set(saved.map((example) => example.sentenceEn.trim().toLowerCase()));
  const merged = [...saved];
  for (const example of incoming) {
    const key = example.sentenceEn.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(example);
  }
  return merged;
}

/**
 * Deduplicates incoming vocabulary captures against existing vault items by `normalizedLemma`.
 * Existing items get `lookupStruggleCount + 1` and unique `sourceContexts` appended without duplicating identical sentences.
 * A meaning or explanation that is missing, because the AI did not answer when the word was saved, is filled
 * from the new capture; one that is there is never replaced.
 */
export async function mergeOrCreateVocabItem({
  existingItems,
  incoming: received,
  userId,
  now = new Date(),
}: MergeOrCreateVocabParams): Promise<MergeOrCreateVocabResult> {
  const incoming = withoutPlaceholders(received);
  const normalized = normalizeLemma(incoming.term);
  const cleanedTerm = incoming.term.trim().replace(/\s+/g, " ");
  const nowIso = now.toISOString();
  const newContext = buildSourceContext(incoming, now);

  const findByLemma = (lemma: string) =>
    existingItems.find(
      (item) => item.normalizedLemma === lemma && (!item.userId || item.userId === userId),
    );
  const found =
    findByLemma(normalized) ??
    (incoming.typedTerm ? findByLemma(normalizeLemma(incoming.typedTerm)) : undefined);

  if (found) {
    const existing = withoutPlaceholders(found);
    const existingSentences = new Set(
      existing.sourceContexts.map((ctx) => ctx.sentence.trim().toLowerCase()),
    );
    const updatedContexts = [...existing.sourceContexts];
    if (newContext && !existingSentences.has(newContext.sentence.toLowerCase())) {
      updatedContexts.push(newContext);
    }

    const nextStruggleCount = existing.lookupStruggleCount + 1;
    const fillMeaning = !hasSavedMeaning(existing) && hasSavedMeaning(incoming);
    const fillAnalysis =
      !existing.nuanceAr && existing.allMeanings.length === 0 && Boolean(incoming.nuanceAr);
    const filled: Partial<ExplanationFields> = {
      ...(!existing.ipa && incoming.ipa ? { ipa: incoming.ipa } : {}),
      ...(fillMeaning
        ? {
            // Found by what was typed: only now does the AI name its dictionary form.
            ...(existing.normalizedLemma !== normalized ? { term: cleanedTerm, normalizedLemma: normalized } : {}),
            primaryMeaningAr: incoming.primaryMeaningAr,
            // Never the level read earlier: the row may have a newer one by now.
            ...(incoming.cefrLevel ? { cefrLevel: incoming.cefrLevel } : {}),
          }
        : {}),
      ...(fillAnalysis
        ? {
            // Without meanings to judge by, a type the caller names replaces one equal to the guess from the
            // term, whoever set it. A logged mistake never turns a saved word into a correction.
            type:
              incoming.type &&
              incoming.type !== "correction" &&
              !incoming.allMeanings?.length &&
              existing.type === inferVocabType(existing.term)
                ? incoming.type
                : refineVocabType(existing, incoming.allMeanings ?? []),
            nuanceAr: incoming.nuanceAr ?? null,
            allMeanings: incoming.allMeanings ?? [],
            examples: mergeExamples(existing.examples, incoming.examples ?? []),
          }
        : {}),
    };
    const updatedItem: VocabItemDto = {
      ...existing,
      ...filled,
      sourceContexts: updatedContexts,
      tags: mergeUniqueStrings(existing.tags, incoming.tags),
      lookupStruggleCount: nextStruggleCount,
      updatedAt: nowIso,
    };

    return {
      status: "deduplicated",
      item: updatedItem,
      filled,
      toastMessage: `Already in your vault — boosted FSRS priority (looked up ${nextStruggleCount}x)`,
    };
  }

  const createdItem: VocabItemDto = {
    id: incoming.id ?? crypto.randomUUID(),
    userId,
    term: cleanedTerm,
    normalizedLemma: normalized,
    type: incoming.type ?? inferVocabType(cleanedTerm, incoming.allMeanings),
    register: incoming.register ?? "work_safe",
    region: incoming.region ?? "Both",
    ipa: incoming.ipa ?? null,
    primaryMeaningAr: incoming.primaryMeaningAr,
    allMeanings: incoming.allMeanings ?? [],
    nuanceAr: incoming.nuanceAr ?? null,
    mnemonicAr: incoming.mnemonicAr ?? null,
    examples: incoming.examples ?? [],
    // `null` is a word nobody has levelled yet.
    cefrLevel: incoming.cefrLevel === undefined ? "B2" : incoming.cefrLevel,
    tags: mergeUniqueStrings([], incoming.tags),
    sourceType: incoming.sourceType,
    sourceUrl: incoming.sourceUrl ?? null,
    sourceContexts: newContext ? [newContext] : [],
    lookupStruggleCount: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    status: "created",
    item: createdItem,
    filled: {},
    toastMessage: `Saved "${createdItem.term}" to your vault and scheduled FSRS review`,
  };
}
