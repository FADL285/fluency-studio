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
    allMeanings: item.allMeanings.map((meaning) => ({
      ...meaning,
      meaningAr: meaning.meaningAr === item.primaryMeaningAr ? primaryMeaningAr : meaning.meaningAr,
      ...(meaning.nuanceAr && meaning.nuanceAr === item.nuanceAr
        ? { nuanceAr: nuanceAr ?? undefined }
        : {}),
      ...(meaning.exampleAr
        ? { exampleAr: translations.get(sentenceKey(meaning.exampleEn)) ?? meaning.exampleAr }
        : {}),
    })),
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

  const [updated] = await db
    .update(vocabItems)
    .set({
      primaryMeaningAr: next.primaryMeaningAr,
      nuanceAr: next.nuanceAr,
      mnemonicAr: next.mnemonicAr,
      examples: next.examples,
      allMeanings: next.allMeanings,
      ...(needsIndexing ? { embedding: null } : {}),
      updatedAt: new Date(),
    })
    .where(owned)
    .returning();
  return updated ? { item: rowToVocabDto(updated), needsIndexing } : null;
}
