import "server-only";
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { generateEmbedding768 } from "@/lib/ai/embeddings";
import { filledVocabText, nextUpdatedAt } from "@/lib/capture/vocab-text";
import { getDb, rowToFsrsCardDto, rowToVocabDto, schema } from "@/lib/db";
import {
  mergeOrCreateVocabItem,
  type IncomingVocabPayload,
  type MergeOrCreateVocabResult,
} from "@/lib/fsrs/dedup";
import { applyStruggleBoost, createInitialFsrsCard } from "@/lib/fsrs/scheduler";
import type { CaptureResponse, FsrsCardDto, VocabItemDto } from "@/lib/types/domain";

export interface SaveWordsInput {
  userId: string;
  /** Set to link every word to this lesson in the same transaction. */
  lessonId?: string;
  words: IncomingVocabPayload[];
  now?: Date;
  /** A word already saved is linked, without counting as a struggle or moving its review closer. */
  repeatable?: boolean;
  /** Queries that land in the same transaction, before the words: all of it is saved or none. */
  alongside?: BatchQueries[number][];
}

export interface SavedWord {
  id: string;
  status: MergeOrCreateVocabResult["status"];
  toastMessage: string;
}

type AppDb = ReturnType<typeof getDb>;
export type BatchQueries = Parameters<AppDb["batch"]>[0];

/** What this save adds to a word's lists, appended in the database so another save's additions stay. */
function addedToLists(
  rows: (typeof schema.vocabItems.$inferSelect)[],
  item: VocabItemDto,
): Partial<Record<"sourceContexts" | "tags", SQL>> {
  const row = rows.find(({ id }) => id === item.id);
  return Object.fromEntries(
    (["sourceContexts", "tags"] as const).flatMap((name) => {
      const column = schema.vocabItems[name];
      const added = item[name].slice(row?.[name].length ?? 0);
      return added.length > 0 ? [[name, sql`${column} || ${sql.param(added, column)}`]] : [];
    }),
  );
}

/** A new review card as its table stores it. */
export function newCardRow(card: FsrsCardDto, now: Date): typeof schema.fsrsCards.$inferInsert {
  return {
    ...card,
    due: new Date(card.due),
    lastReview: null,
    createdAt: now,
    updatedAt: now,
  };
}

async function saveOnce(input: SaveWordsInput): Promise<SavedWord[]> {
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

  const results: MergeOrCreateVocabResult[] = [];
  const newCards: FsrsCardDto[] = [];
  const boostedCards: FsrsCardDto[] = [];

  for (const incoming of input.words) {
    const result = await mergeOrCreateVocabItem({ existingItems, userId, now, incoming });
    results.push(result);
    const card = cardByItem.get(result.item.id);
    if (card) {
      if (!input.repeatable) boostedCards.push(await applyStruggleBoost(card, now));
    } else {
      newCards.push(
        await createInitialFsrsCard({
          id: crypto.randomUUID(),
          userId,
          itemType: "vocab",
          itemId: result.item.id,
          now,
        }),
      );
    }
  }

  const created = results.filter(({ status }) => status === "created");
  const queries: BatchQueries[number][] = [...(input.alongside ?? [])];
  if (created.length > 0) {
    queries.push(
      db
        .insert(schema.vocabItems)
        .values(created.map(({ item }) => ({ ...item, userId, createdAt: now, updatedAt: now }))),
    );
  }
  for (const { status, item, filled } of results) {
    if (status === "created") continue;
    queries.push(
      db
        .update(schema.vocabItems)
        .set({
          ...filledVocabText(vocabRows, { item, filled }),
          ...addedToLists(vocabRows, item),
          ...(input.repeatable
            ? {}
            : { lookupStruggleCount: sql`${schema.vocabItems.lookupStruggleCount} + 1` }),
          updatedAt: nextUpdatedAt(now),
        })
        .where(and(eq(schema.vocabItems.id, item.id), eq(schema.vocabItems.userId, userId))),
    );
  }
  const existingIds = [...new Set(results.filter(({ status }) => status !== "created").map(({ item }) => item.id))];
  if (existingIds.length > 0) {
    // The updates above have locked these words. One that is gone was deleted, or joined into
    // another word, after the read.
    const found = db.select({ id: schema.vocabItems.id }).from(schema.vocabItems).where(inArray(schema.vocabItems.id, existingIds));
    queries.push(rollBackUnless(sql`(select count(*) from (${found}) as "found") = ${existingIds.length}`));
  }
  if (newCards.length > 0) {
    queries.push(db.insert(schema.fsrsCards).values(newCards.map((card) => newCardRow(card, now))));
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
          results.map(({ item }) => ({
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

  return results.map(({ status, item, toastMessage }) => ({ id: item.id, status, toastMessage }));
}

export const UNIQUE_VIOLATION = "23505";
export const ROLLED_BACK = "22012";

/** A query that rolls its whole batch back unless `condition` holds. Dividing by zero is the one way to do that. */
export function rollBackUnless(condition: SQL) {
  return getDb()
    .select({ ok: sql`1 / (case when ${condition} then 1 else 0 end)` })
    .from(sql`(select 1) as "check"`);
}

/** A Postgres error with this code, thrown directly or wrapped by Drizzle. */
export function isPgError(error: unknown, expected: string): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, cause } = error as { code?: unknown; cause?: unknown };
  return code === expected || isPgError(cause, expected);
}

/**
 * The one way a word gets into the vault. New words get a review card; a word already there
 * gets the new context, tags and any missing explanation, and its review moves closer.
 *
 * Two reads and one transaction, however many words: either every word, card and lesson link
 * lands or none does. Terms must be unique by lemma. New words have no embedding yet.
 */
export async function saveWords(input: SaveWordsInput): Promise<SavedWord[]> {
  if (input.words.length === 0) return [];
  try {
    return await saveOnce(input);
  } catch (error) {
    // Only when one of these words was saved in another tab (unique lemma), or went away,
    // since the read: nothing was written, so read again and start over. After any
    // other error the batch may have landed, and a retry would boost its new cards.
    if (!isPgError(error, UNIQUE_VIOLATION) && !isPgError(error, ROLLED_BACK)) throw error;
    return saveOnce(input);
  }
}

/** Saves one word, adds it to semantic search, and returns it with its card as they now stand. */
export async function saveWord(
  incoming: IncomingVocabPayload,
  options: Omit<SaveWordsInput, "words">,
): Promise<CaptureResponse> {
  const { vocabItems, fsrsCards } = schema;
  const { userId } = options;
  const [{ id, status, toastMessage }] = await saveWords({ ...options, words: [incoming] });

  // Read back rather than assembled: a correction or review made meanwhile was kept.
  const db = getDb();
  const [[itemRow], [cardRow]] = await Promise.all([
    db.select().from(vocabItems).where(and(eq(vocabItems.id, id), eq(vocabItems.userId, userId))),
    db
      .select()
      .from(fsrsCards)
      .where(and(eq(fsrsCards.userId, userId), eq(fsrsCards.itemType, "vocab"), eq(fsrsCards.itemId, id))),
  ]);
  if (!itemRow || !cardRow) throw new Error("The word was deleted while it was being saved.");
  const item = rowToVocabDto(itemRow);

  if (status === "created") {
    const embedding = await generateEmbedding768(`${item.term} — ${item.primaryMeaningAr}`);
    if (embedding) {
      await db
        .update(vocabItems)
        .set({ embedding })
        // A meaning edited since the read has its own indexing run; this vector is stale.
        .where(and(eq(vocabItems.id, id), eq(vocabItems.primaryMeaningAr, item.primaryMeaningAr)))
        // The word is saved by now, and keyword search finds it without a vector.
        .catch((error: unknown) => console.error("[capture] indexing a word failed", error));
    }
  }

  return { status, item, card: rowToFsrsCardDto(cardRow), toastMessage };
}
