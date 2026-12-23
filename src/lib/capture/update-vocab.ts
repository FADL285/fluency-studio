import "server-only";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import type { vocabEditSchema } from "@/lib/capture/schemas";
import { nextUpdatedAt, vocabTextUnchanged } from "@/lib/capture/vocab-text";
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

/** Applies a correction to a saved word's Arabic text or type. Fields left out keep their saved text. */
function applyVocabEdit(item: VocabItemDto, edit: VocabEdit): VocabItemDto {
  const primaryMeaningAr = edit.primaryMeaningAr ?? item.primaryMeaningAr;
  const nuanceAr = edit.nuanceAr === undefined ? item.nuanceAr : edit.nuanceAr || null;
  const translations = new Map(
    (edit.examples ?? []).map((example) => [sentenceKey(example.sentenceEn), example.meaningAr]),
  );

  const meanings = new Map((edit.meanings ?? []).map((meaning) => [meaning.index, meaning]));

  return {
    ...item,
    type: edit.type ?? item.type,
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
        // Corrects a translation that is there; never adds one.
        exampleAr: meaning.exampleAr
          ? (translations.get(sentenceKey(meaning.exampleEn)) ?? meaning.exampleAr)
          : meaning.exampleAr,
      };
    }),
  };
}

/** The parts of an edit that point at an example or a meaning the word does not have. */
function missingParts(item: VocabItemDto, edit: VocabEdit): string[] {
  const sentences = new Set(
    [
      ...item.examples.map((example) => example.sentenceEn),
      // Only the first meanings' examples are copied to `examples`; the others have their own.
      ...item.allMeanings.filter((meaning) => meaning.exampleAr).map((meaning) => meaning.exampleEn),
    ].map(sentenceKey),
  );
  return [
    ...(edit.examples ?? [])
      .filter((example) => !sentences.has(sentenceKey(example.sentenceEn)))
      .map((example) => `example "${example.sentenceEn}"`),
    ...(edit.meanings ?? [])
      .filter((meaning) => meaning.index >= item.allMeanings.length)
      .map((meaning) => `meaning ${meaning.index}`),
  ];
}

/** The parts an edit corrects twice in different ways: only one of the texts could be saved. */
function repeatedParts(edit: VocabEdit): string[] {
  const translations = new Map<string, string>();
  const indexes = new Set<number>();
  return [
    ...(edit.examples ?? [])
      .filter(({ sentenceEn, meaningAr }) => {
        const key = sentenceKey(sentenceEn);
        const first = translations.get(key) ?? meaningAr;
        translations.set(key, first);
        return first !== meaningAr;
      })
      .map((example) => `example "${example.sentenceEn}"`),
    ...(edit.meanings ?? [])
      .filter(({ index }) => indexes.size === indexes.add(index).size)
      .map((meaning) => `meaning ${meaning.index}`),
  ];
}

/** An edit that could not be applied as sent. Nothing was written. */
export class VocabEditConflictError extends Error {}

const MAX_ATTEMPTS = 3;

/**
 * Corrects a saved word's Arabic text or type without touching its review schedule or struggle count.
 * Returns `null` when the learner has no such word.
 */
export async function updateVocabForUser(
  userId: string,
  target: { id: string } | { term: string },
  edit: VocabEdit,
): Promise<VocabEditResult | null> {
  const repeated = repeatedParts(edit);
  if (repeated.length > 0) {
    throw new VocabEditConflictError(`Nothing was changed. Sent more than once: ${repeated.join(", ")}.`);
  }

  const db = getDb();
  const { vocabItems } = schema;
  const owned = and(
    eq(vocabItems.userId, userId),
    "id" in target
      ? eq(vocabItems.id, target.id)
      : eq(vocabItems.normalizedLemma, normalizeLemma(target.term)),
  );

  // Another write can change the word between the read and the update. Then nothing is
  // written, and the edit is applied again to the new text, so both changes are kept.
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const [row] = await db.select().from(vocabItems).where(owned).limit(1);
    if (!row) return null;

    const saved = rowToVocabDto(row);
    const missing = missingParts(saved, edit);
    if (missing.length > 0) {
      throw new VocabEditConflictError(`Nothing was changed. Not found on this word: ${missing.join(", ")}.`);
    }

    if (edit.type && saved.type === "correction") {
      throw new VocabEditConflictError("Nothing was changed. This is a logged mistake, so it has no word type.");
    }

    const next = applyVocabEdit(saved, edit);
    const needsIndexing = next.primaryMeaningAr !== saved.primaryMeaningAr;
    const [updated] = await db
      .update(vocabItems)
      .set({
        ...(edit.type ? { type: edit.type } : {}),
        primaryMeaningAr: next.primaryMeaningAr,
        nuanceAr: next.nuanceAr,
        mnemonicAr: next.mnemonicAr,
        examples: next.examples,
        allMeanings: next.allMeanings,
        ...(needsIndexing ? { embedding: null } : {}),
        updatedAt: nextUpdatedAt(new Date()),
      })
      .where(and(owned, vocabTextUnchanged(row)))
      .returning();
    if (updated) return { item: rowToVocabDto(updated), needsIndexing };
  }
  throw new VocabEditConflictError("This word is being changed somewhere else. Try again.");
}
