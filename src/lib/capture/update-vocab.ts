import "server-only";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import type { vocabEditSchema } from "@/lib/capture/schemas";
import { getDb, rowToVocabDto, schema } from "@/lib/db";
import { normalizeLemma } from "@/lib/fsrs/dedup";
import type { VocabItemDto } from "@/lib/types/domain";

export type VocabEdit = z.infer<typeof vocabEditSchema>;

export interface VocabEditResult {
  item: VocabItemDto;
  /** The search embedding was cleared because the meaning changed; pass the item to `indexImportedItems`. */
  needsIndexing: boolean;
}

const sentenceKey = (sentence: string) => sentence.trim().toLowerCase();

/** Applies a correction to a saved word's Arabic text. Fields left out keep their saved text. */
function applyVocabEdit(item: VocabItemDto, edit: VocabEdit): VocabItemDto {
  const primaryMeaningAr = edit.primaryMeaningAr ?? item.primaryMeaningAr;
  const nuanceAr = edit.nuanceAr === undefined ? item.nuanceAr : edit.nuanceAr || null;
  const translations = new Map(
    (edit.examples ?? []).map((example) => [sentenceKey(example.sentenceEn), example.meaningAr]),
  );

  const meanings = new Map((edit.meanings ?? []).map((meaning) => [meaning.index, meaning]));

  return {
    ...item,
    primaryMeaningAr,
    nuanceAr,
    mnemonicAr: edit.mnemonicAr === undefined ? item.mnemonicAr : edit.mnemonicAr || null,
    examples: item.examples.map((example) => ({
      ...example,
      meaningAr: translations.get(sentenceKey(example.sentenceEn)) ?? example.meaningAr,
    })),
    // The review card also lists every meaning. Where it repeats the text being corrected,
    // correct it there too, so the old mistake does not stay on the card.
    allMeanings: item.allMeanings.map((meaning, index) => {
      const own = meanings.get(index);
      const repeated = meaning.nuanceAr && meaning.nuanceAr === item.nuanceAr ? nuanceAr : meaning.nuanceAr;
      return {
        ...meaning,
        meaningAr:
          own?.meaningAr ??
          (meaning.meaningAr === item.primaryMeaningAr ? primaryMeaningAr : meaning.meaningAr),
        nuanceAr: (own?.nuanceAr ?? repeated) || undefined,
        exampleAr: meaning.exampleAr
          ? (translations.get(sentenceKey(meaning.exampleEn)) ?? meaning.exampleAr)
          : meaning.exampleAr,
      };
    }),
  };
}

/**
 * Corrects a saved word's Arabic text without touching its review schedule or struggle count.
 * Returns `null` when the learner has no such word.
 */
export async function updateVocabForUser(
  userId: string,
  target: { id: string } | { term: string },
  edit: VocabEdit,
): Promise<VocabEditResult | null> {
  const db = getDb();
  const { vocabItems } = schema;
  const owned = and(
    eq(vocabItems.userId, userId),
    "id" in target
      ? eq(vocabItems.id, target.id)
      : eq(vocabItems.normalizedLemma, normalizeLemma(target.term)),
  );

  const [row] = await db.select().from(vocabItems).where(owned).limit(1);
  if (!row) return null;

  const saved = rowToVocabDto(row);
  const next = applyVocabEdit(saved, edit);
  const needsIndexing = next.primaryMeaningAr !== saved.primaryMeaningAr;

  // Write only what this edit changed, so a write to another field in the meantime is kept.
  const changed = <K extends keyof VocabItemDto>(key: K) =>
    JSON.stringify(next[key]) === JSON.stringify(saved[key]) ? undefined : next[key];

  const [updated] = await db
    .update(vocabItems)
    .set({
      primaryMeaningAr: changed("primaryMeaningAr"),
      nuanceAr: changed("nuanceAr"),
      mnemonicAr: changed("mnemonicAr"),
      examples: changed("examples"),
      allMeanings: changed("allMeanings"),
      ...(needsIndexing ? { embedding: null } : {}),
      updatedAt: new Date(),
    })
    .where(owned)
    .returning();
  return updated ? { item: rowToVocabDto(updated), needsIndexing } : null;
}
