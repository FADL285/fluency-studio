import "server-only";
import { and, eq, ne, notLike, or, sql } from "drizzle-orm";
import { UnusableAnswerError } from "@/lib/ai/cache";
import { analyzeWordWithAi } from "@/lib/ai/client";
import { generateEmbedding768 } from "@/lib/ai/embeddings";
import { isGeminiConfigured } from "@/lib/ai/gemini";
import {
  hasSavedMeaning,
  PLACEHOLDER_MEANING,
  PLACEHOLDER_NUANCE,
  withoutPlaceholders,
} from "@/lib/ai/placeholder";
import { AiQuotaExceededError } from "@/lib/ai/quota";
import { joinWords } from "@/lib/capture/join-words";
import { isPgError, UNIQUE_VIOLATION } from "@/lib/capture/save-words";
import { getDb, schema } from "@/lib/db";
import { mergeExamples, normalizeLemma } from "@/lib/fsrs/dedup";
import { refineVocabType } from "@/lib/utils";

/** Few enough to leave most of Gemini's free daily requests to the learner. */
const WORDS_PER_RUN = 10;
/** Two failures in a row mean the AI is down, not that one word is odd: wait for the next run. */
const MAX_FAILURES_IN_A_ROW = 2;

export interface FillResult {
  pending: number;
  filled: number;
  failed: number;
}

/**
 * Explains words that were saved while the AI did not answer. Replaces only what is
 * missing or filler: a learner's own meaning and the review schedule stay as they are, and
 * a word edited while the AI was thinking is left alone.
 *
 * Only the AI knows that "mulled over" is "mull over", so the word also gets its dictionary form
 * here. If that form is already saved, the two are one word and are joined.
 */
export async function fillPendingExplanations(deadline: number): Promise<FillResult> {
  const result: FillResult = { pending: 0, filled: 0, failed: 0 };
  if (!isGeminiConfigured()) return result;

  const db = getDb();
  const { vocabItems } = schema;
  // As text: a Date would drop the microseconds the comparisons below need.
  const versionedWord = { row: vocabItems, readVersion: sql<string>`${vocabItems.updatedAt}::text` };
  const rows = await db
    .select(versionedWord)
    .from(vocabItems)
    .where(
      and(
        or(
          eq(vocabItems.primaryMeaningAr, ""),
          sql`${vocabItems.primaryMeaningAr} ~ ${PLACEHOLDER_MEANING.source}`,
          sql`${vocabItems.nuanceAr} ~ ${PLACEHOLDER_NUANCE.source}`,
        ),
        // A saved link has no word to explain.
        notLike(vocabItems.term, "Note from %"),
      ),
    )
    // Random, so a word the AI keeps failing on can't block the others.
    .orderBy(sql`random()`)
    .limit(WORDS_PER_RUN);
  result.pending = rows.length;

  let failuresInARow = 0;
  for (const { row, readVersion } of rows) {
    if (Date.now() >= deadline || failuresInARow >= MAX_FAILURES_IN_A_ROW) break;
    try {
      const { data } = await analyzeWordWithAi({
        userId: row.userId,
        word: row.term,
        sentence: row.sourceContexts[0]?.sentence || row.term,
      });
      if (!data.contextMeaningAr?.trim()) throw new Error("The AI answered without a meaning.");

      const term = data.term?.trim().replace(/\s+/g, " ") ?? "";
      const lemma = normalizeLemma(term);
      let renamed = !hasSavedMeaning(row) && lemma !== "" && lemma !== normalizeLemma(row.term);

      const primaryMeaningAr = hasSavedMeaning(row) ? row.primaryMeaningAr : data.contextMeaningAr;
      const saved = withoutPlaceholders(row);
      const aiMeanings = Array.isArray(data.allMeanings) ? data.allMeanings : [];
      const allMeanings = saved.allMeanings.length > 0 ? saved.allMeanings : aiMeanings;
      const fillerMeaning = PLACEHOLDER_MEANING.test(row.primaryMeaningAr);
      const embedding = await generateEmbedding768(`${renamed ? term : row.term} — ${primaryMeaningAr}`);
      const explained = {
        primaryMeaningAr,
        nuanceAr: saved.nuanceAr || data.contextExplanationAr || null,
        ipa: saved.ipa || data.ipa || null,
        allMeanings,
        type: refineVocabType(row, allMeanings),
        examples: mergeExamples(
          saved.examples,
          aiMeanings.slice(0, 2).map((meaning) => ({
            sentenceEn: meaning.exampleEn ?? "",
            meaningAr: meaning.exampleAr ?? meaning.meaningAr,
            contextTag: "everyday" as const,
          })),
        ),
        // The level saved with a filler meaning was a guess.
        cefrLevel: (fillerMeaning ? null : row.cefrLevel) ?? data.cefrLevel ?? row.cefrLevel,
        ...(embedding ? { embedding } : {}),
      };

      if (renamed) {
        const [word] = await db
          .select(versionedWord)
          .from(vocabItems)
          .where(
            and(eq(vocabItems.userId, row.userId), eq(vocabItems.normalizedLemma, lemma), ne(vocabItems.id, row.id)),
          );
        // One word holds one of each: with details of its own on both sides, joining would drop some.
        const other = word && withoutPlaceholders(word.row);
        if (
          other &&
          ((saved.nuanceAr && other.nuanceAr) ||
            (saved.mnemonicAr && other.mnemonicAr) ||
            (saved.allMeanings.length > 0 && other.allMeanings.length > 0))
        ) {
          renamed = false;
        } else if (word) {
          if (await joinWords({ row, readVersion }, word, explained)) result.filled += 1;
          failuresInARow = 0;
          continue;
        }
      }

      const updated = await db
        .update(vocabItems)
        // Leaves updated_at alone: the vault sorts by it, and the learner did not touch the word.
        .set({ ...(renamed ? { term, normalizedLemma: lemma } : {}), ...explained })
        .where(
          and(
            eq(vocabItems.id, row.id),
            // Every edit and re-save changes updated_at.
            sql`${vocabItems.updatedAt}::text = ${readVersion}`,
          ),
        )
        .returning({ id: vocabItems.id });
      result.filled += updated.length;
      failuresInARow = 0;
    } catch (error) {
      result.failed += 1;
      // One learner's daily limit says nothing about the next learner's word, and an unusable
      // answer, or its word saved a moment ago (the next run joins them), shows that the AI is up.
      if (error instanceof UnusableAnswerError || isPgError(error, UNIQUE_VIOLATION)) failuresInARow = 0;
      else if (!(error instanceof AiQuotaExceededError)) failuresInARow += 1;
      console.warn("[pending-words] skipped:", error instanceof Error ? error.message : error);
    }
  }
  return result;
}
