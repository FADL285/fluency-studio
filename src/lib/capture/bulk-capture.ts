import "server-only";
import { type SQL, and, desc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { analyzeWordWithAi } from "@/lib/ai/client";
import { generateEmbedding768, generateEmbeddings768 } from "@/lib/ai/embeddings";
import { isGeminiConfigured } from "@/lib/ai/gemini";
import { mapWithConcurrency } from "@/lib/concurrency";
import { filledVocabText, nextUpdatedAt } from "@/lib/capture/vocab-text";
import { getDb, rowToFsrsCardDto, rowToVocabDto, schema } from "@/lib/db";
import { mergeOrCreateVocabItem, type MergeOrCreateVocabResult } from "@/lib/fsrs/dedup";
import { applyStruggleBoost, createInitialFsrsCard } from "@/lib/fsrs/scheduler";
import type { CefrLevel, FsrsCardDto, VocabItemDto } from "@/lib/types/domain";
import { refineVocabType } from "@/lib/utils";

/** A word that already has its meaning, so saving it doesn't need the AI. */
interface WordWithMeaning {
  term: string;
  meaning: string;
  example?: string;
  ipa?: string;
  cefrLevel?: CefrLevel;
}

interface BulkSaveInput {
  userId: string;
  /** Set to link every word to this lesson in the same transaction. */
  lessonId?: string;
  words: WordWithMeaning[];
  sourceType: string;
  sourceUrl?: string;
  tags: string[];
  now?: Date;
  /** A word already saved is linked, without counting as a struggle or moving its review closer. */
  repeatable?: boolean;
}

export interface BulkSaveResult {
  created: number;
  deduplicated: number;
  /** The new items, still without an embedding. */
  createdIds: string[];
}

type AppDb = ReturnType<typeof getDb>;
type BatchQueries = Parameters<AppDb["batch"]>[0];

function cardRow(card: FsrsCardDto, now: Date): typeof schema.fsrsCards.$inferInsert {
  return {
    id: card.id,
    userId: card.userId,
    itemType: card.itemType,
    itemId: card.itemId,
    state: card.state,
    due: new Date(card.due),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: card.elapsedDays,
    scheduledDays: card.scheduledDays,
    reps: card.reps,
    lapses: card.lapses,
    lastReview: null,
    createdAt: now,
    updatedAt: now,
  };
}

async function saveOnce(input: BulkSaveInput): Promise<BulkSaveResult> {
  const { userId, lessonId } = input;
  const now = input.now ?? new Date();
  const db = getDb();

  const [vocabRows, cardRows] = await Promise.all([
    db.select().from(schema.vocabItems).where(eq(schema.vocabItems.userId, userId)),
    db
      .select()
      .from(schema.fsrsCards)
      .where(and(eq(schema.fsrsCards.userId, userId), eq(schema.fsrsCards.itemType, "vocab"))),
  ]);
  const existingItems = vocabRows.map(rowToVocabDto);
  const cardByItem = new Map(cardRows.map((row) => [row.itemId, rowToFsrsCardDto(row)]));

  const created: VocabItemDto[] = [];
  const updated: Pick<MergeOrCreateVocabResult, "item" | "filled">[] = [];
  const newCards: FsrsCardDto[] = [];
  const boostedCards: FsrsCardDto[] = [];

  for (const word of input.words) {
    const { status, item, filled } = await mergeOrCreateVocabItem({
      existingItems,
      userId,
      now,
      incoming: {
        term: word.term,
        primaryMeaningAr: word.meaning,
        contextSentence: word.example,
        ipa: word.ipa,
        cefrLevel: word.cefrLevel,
        sourceType: input.sourceType,
        sourceUrl: input.sourceUrl ?? null,
        tags: input.tags,
      },
    });
    if (status === "created") created.push(item);
    else updated.push({ item, filled });
    const card = status === "created" ? undefined : cardByItem.get(item.id);
    if (card) {
      if (!input.repeatable) boostedCards.push(await applyStruggleBoost(card, now));
    } else {
      newCards.push(
        await createInitialFsrsCard({
          id: crypto.randomUUID(),
          userId,
          itemType: "vocab",
          itemId: item.id,
          now,
        }),
      );
    }
  }

  const queries: BatchQueries[number][] = [];
  if (created.length > 0) {
    queries.push(
      db.insert(schema.vocabItems).values(
        created.map((item) => ({ ...item, userId, createdAt: now, updatedAt: now })),
      ),
    );
  }
  for (const { item, filled } of updated) {
    queries.push(
      db
        .update(schema.vocabItems)
        .set({
          ...filledVocabText(vocabRows, { item, filled }),
          sourceContexts: item.sourceContexts,
          tags: item.tags,
          ...(input.repeatable
            ? {}
            : { lookupStruggleCount: sql`${schema.vocabItems.lookupStruggleCount} + 1` }),
          updatedAt: nextUpdatedAt(now),
        })
        .where(and(eq(schema.vocabItems.id, item.id), eq(schema.vocabItems.userId, userId))),
    );
  }
  if (newCards.length > 0) {
    queries.push(db.insert(schema.fsrsCards).values(newCards.map((card) => cardRow(card, now))));
  }
  for (const card of boostedCards) {
    queries.push(
      db
        .update(schema.fsrsCards)
        .set({ due: new Date(card.due), updatedAt: now })
        // A review in another tab since the read has already set a new due date: keep it.
        .where(and(eq(schema.fsrsCards.id, card.id), eq(schema.fsrsCards.reps, card.reps))),
    );
  }
  if (lessonId) {
    queries.push(
      db
        .insert(schema.lessonItems)
        .values(
          [...created, ...updated.map(({ item }) => item)].map((item) => ({
            id: crypto.randomUUID(),
            lessonId,
            userId,
            itemType: "vocab" as const,
            itemId: item.id,
            createdAt: now,
          })),
        )
        .onConflictDoNothing(),
    );
  }
  await db.batch(queries as unknown as BatchQueries);

  return {
    created: created.length,
    deduplicated: updated.length,
    createdIds: created.map((item) => item.id),
  };
}

/** Postgres unique_violation, thrown directly or wrapped by Drizzle. */
function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, cause } = error as { code?: unknown; cause?: unknown };
  return code === "23505" || isUniqueViolation(cause);
}

/**
 * Saves many words that already have a meaning in two reads and one
 * transaction, without waiting for the AI: a class of 40 words takes about as
 * long as one. Either every word, card and lesson link lands or none does.
 * Terms must be unique by lemma.
 */
export async function saveWordsWithMeaning(input: BulkSaveInput): Promise<BulkSaveResult> {
  if (input.words.length === 0) return { created: 0, deduplicated: 0, createdIds: [] };
  try {
    return await saveOnce(input);
  } catch (error) {
    // Only when another tab saved one of these words since the read (unique lemma):
    // nothing was written, so read again and treat it as an existing word. After any
    // other error the batch may have landed, and a retry would boost its new cards.
    if (!isUniqueViolation(error)) throw error;
    return saveOnce(input);
  }
}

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
