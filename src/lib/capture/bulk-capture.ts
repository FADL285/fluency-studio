import "server-only";
import { type SQL, and, desc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { analyzeWordWithAi } from "@/lib/ai/client";
import { generateEmbedding768, generateEmbeddings768 } from "@/lib/ai/embeddings";
import { isGeminiConfigured } from "@/lib/ai/gemini";
import { mapWithConcurrency } from "@/lib/concurrency";
import type { BatchQueries } from "@/lib/capture/save-words";
import { getDb, schema } from "@/lib/db";
import { refineVocabType } from "@/lib/utils";

/** Leftovers from earlier imports to retry each time; Gemini takes up to 100 texts a call. */
const INDEX_BACKLOG_LIMIT = 50;

/**
 * Adds embeddings to imported words and rules, so semantic search finds them.
 * One call for all of them, after the response: if it fails they are saved and
 * reviewable, only missing from semantic search until a later import. Each run
 * also retries a few of the learner's older items that still have no embedding.
 */
export async function indexImportedItems(
  userId: string,
  ids: { vocabIds: string[]; grammarIds: string[] },
): Promise<void> {
  const { vocabItems, grammarNotes } = schema;
  try {
    await indexItems(
      and(eq(vocabItems.userId, userId), inArray(vocabItems.id, ids.vocabIds)),
      and(eq(grammarNotes.userId, userId), inArray(grammarNotes.id, ids.grammarIds)),
    );
    await indexItems(
      and(eq(vocabItems.userId, userId), isNull(vocabItems.embedding), notInArray(vocabItems.id, ids.vocabIds)),
      and(eq(grammarNotes.userId, userId), isNull(grammarNotes.embedding), notInArray(grammarNotes.id, ids.grammarIds)),
      INDEX_BACKLOG_LIMIT,
    );
  } catch (error) {
    console.warn("[import] search index skipped:", error instanceof Error ? error.message : error);
  }
}

/** Embeds the matching words and rules in one call. `limit` applies to each of the two. */
async function indexItems(wordFilter: SQL | undefined, ruleFilter: SQL | undefined, limit = 100): Promise<void> {
  const db = getDb();
  const { vocabItems, grammarNotes } = schema;
  const [words, rules] = await Promise.all([
    db
      .select({ id: vocabItems.id, term: vocabItems.term, meaning: vocabItems.primaryMeaningAr })
      .from(vocabItems)
      .where(wordFilter)
      .orderBy(desc(vocabItems.createdAt))
      .limit(limit),
    db
      .select({ id: grammarNotes.id, title: grammarNotes.title, explanation: grammarNotes.explanationAr })
      .from(grammarNotes)
      .where(ruleFilter)
      .orderBy(desc(grammarNotes.createdAt))
      .limit(limit),
  ]);
  if (words.length + rules.length === 0) return;
  const vectors = await generateEmbeddings768([
    ...words.map((word) => `${word.term} — ${word.meaning}`),
    ...rules.map((rule) => `${rule.title} — ${rule.explanation}`),
  ]);
  if (!vectors) return;
  const updates: BatchQueries[number][] = [
    ...words.map((word, i) =>
      db.update(vocabItems).set({ embedding: vectors[i] }).where(
        // A meaning edited since the read has its own indexing run; this vector is stale.
        and(eq(vocabItems.id, word.id), eq(vocabItems.primaryMeaningAr, word.meaning)),
      ),
    ),
    ...rules.map((rule, i) =>
      db
        .update(grammarNotes)
        .set({ embedding: vectors[words.length + i] })
        .where(eq(grammarNotes.id, rule.id)),
    ),
  ];
  await db.batch(updates as unknown as BatchQueries);
}

const ENRICH_CONCURRENCY = 4;

/** `filler` when the saved list is empty, otherwise the saved list. */
function fillEmptyList(
  column: typeof schema.vocabItems.allMeanings | typeof schema.vocabItems.examples,
  filler: unknown[],
): SQL {
  return sql`case when jsonb_array_length(${column}) = 0 then ${sql.param(filler, column)} else ${column} end`;
}

/**
 * Adds IPA, nuance, other meanings, examples, CEFR level and an embedding to
 * words pasted with only a meaning. Runs after the response, so it stops starting new
 * words once `deadline` (epoch ms) passes and skips a word whose AI call fails: that word
 * keeps its meaning and card. Only empty details are filled: these words were saved without
 * any, so text found there was written by the learner since.
 */
export async function enrichSavedWords(
  userId: string,
  ids: string[],
  deadline: number,
): Promise<{ enriched: number; skipped: number }> {
  if (ids.length === 0 || !isGeminiConfigured()) return { enriched: 0, skipped: ids.length };
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.vocabItems)
    .where(and(eq(schema.vocabItems.userId, userId), inArray(schema.vocabItems.id, ids)));

  const outcomes = await mapWithConcurrency(rows, ENRICH_CONCURRENCY, async (row) => {
    if (Date.now() >= deadline) return false;
    try {
      const [{ data }, embedding] = await Promise.all([
        analyzeWordWithAi({
          userId,
          word: row.term,
          sentence: row.sourceContexts[0]?.sentence || row.term,
        }),
        generateEmbedding768(`${row.term} — ${row.primaryMeaningAr}`),
      ]);
      const allMeanings = Array.isArray(data.allMeanings) ? data.allMeanings : [];
      const { vocabItems } = schema;
      const examples = allMeanings.slice(0, 2).map((meaning) => ({
        sentenceEn: meaning.exampleEn,
        meaningAr: meaning.exampleAr ?? meaning.meaningAr,
        contextTag: "everyday" as const,
      }));
      // Decided per field while writing: text the learner added while the AI was working
      // stays, and the word still gets the rest of its details.
      const updated = await db
        .update(vocabItems)
        .set({
          ipa: data.ipa || null,
          nuanceAr: sql`coalesce(nullif(${vocabItems.nuanceAr}, ''), ${data.contextExplanationAr || null})`,
          // Only together with the meanings it comes from.
          type: sql`case when ${vocabItems.type} = ${row.type} and jsonb_array_length(${vocabItems.allMeanings}) = 0
            then ${refineVocabType(row, allMeanings)} else ${vocabItems.type} end`,
          allMeanings: fillEmptyList(vocabItems.allMeanings, allMeanings),
          examples: fillEmptyList(vocabItems.examples, examples),
          cefrLevel: data.cefrLevel ?? row.cefrLevel,
          ...(embedding
            ? {
                embedding: sql`case when ${vocabItems.primaryMeaningAr} = ${row.primaryMeaningAr}
                  then ${sql.param(embedding, vocabItems.embedding)} else ${vocabItems.embedding} end`,
              }
            : {}),
        })
        .where(and(eq(vocabItems.id, row.id), eq(vocabItems.userId, userId), isNull(vocabItems.ipa)))
        .returning({ id: vocabItems.id });
      return updated.length > 0;
    } catch (error) {
      console.warn("[import] word details skipped:", error instanceof Error ? error.message : error);
      return false;
    }
  });

  const enriched = outcomes.filter(Boolean).length;
  return { enriched, skipped: ids.length - enriched };
}
