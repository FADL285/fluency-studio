import "server-only";
import { and, eq, inArray, notExists, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { hasSavedMeaning, withoutPlaceholders } from "@/lib/ai/placeholder";
import { isPgError, type BatchQueries } from "@/lib/capture/save-words";
import { nextUpdatedAt } from "@/lib/capture/vocab-text";
import { getDb, rowToFsrsCardDto, schema } from "@/lib/db";
import { mergeExamples } from "@/lib/fsrs/dedup";
import { applyStruggleBoost } from "@/lib/fsrs/scheduler";

const { vocabItems, fsrsCards, reviewLogs, lessonItems } = schema;
type VocabRow = typeof vocabItems.$inferSelect;
const DIVISION_BY_ZERO = "22012";

/** A row and its `updated_at` as text: a Date would drop the microseconds. */
export interface VersionedWord {
  row: VocabRow;
  readVersion: string;
}

/**
 * Joins `inflected`, a word that was waiting for its explanation, into `word`, the same word
 * already saved under its dictionary form. It counts as saving `word` again: contexts, tags and
 * lessons are added, missing details are filled in and the review moves closer. Of two review
 * cards, the one with more reviews behind it stays, with the logged reviews of both.
 *
 * All or nothing: returns false, with nothing written, if either word was edited or reviewed
 * since it was read.
 *
 * @param explained What the AI now says about the word, on top of what the learner saved with it.
 */
export async function joinWords(
  inflected: VersionedWord,
  word: VersionedWord,
  explained: Partial<VocabRow>,
  now = new Date(),
): Promise<boolean> {
  const db = getDb();
  const { userId } = word.row;
  const wordId = word.row.id;
  const inflectedId = inflected.row.id;
  const ids = [wordId, inflectedId];
  const theirCards = and(
    eq(fsrsCards.userId, userId),
    inArray(fsrsCards.itemId, ids),
    inArray(fsrsCards.itemType, ["vocab", "vocab_reverse", "vocab_listen"]),
  );
  const cards = await db.select().from(fsrsCards).where(theirCards);

  const asRead = ({ row, readVersion }: VersionedWord) =>
    sql`exists (${db
      .select({ id: vocabItems.id })
      .from(vocabItems)
      .where(
        and(
          eq(vocabItems.id, row.id),
          // The hourly job renames a word without touching updated_at.
          eq(vocabItems.normalizedLemma, row.normalizedLemma),
          sql`${vocabItems.updatedAt}::text = ${readVersion}`,
        ),
      )})`;
  // A rating adds one to reps, and a graduated card gets new sibling cards.
  const cardsAsRead = sql`exists (${db
    .select({ one: sql`1` })
    .from(fsrsCards)
    .where(theirCards)
    .having(
      sql`count(*) = ${cards.length} and coalesce(sum(${fsrsCards.reps}), 0) = ${cards.reduce((sum, card) => sum + card.reps, 0)}`,
    )})`;

  const queries: BatchQueries[number][] = [
    // Edits and reviews wait from here on. Dividing by zero is the one way for a batch to
    // roll itself back.
    db.select({ id: vocabItems.id }).from(vocabItems).where(inArray(vocabItems.id, ids)).orderBy(vocabItems.id).for("update"),
    db.select({ id: fsrsCards.id }).from(fsrsCards).where(theirCards).orderBy(fsrsCards.id).for("update"),
    db.select({
      unchanged: sql`1 / (case when ${asRead(inflected)} and ${asRead(word)} and ${cardsAsRead} then 1 else 0 end)`,
    }).from(sql`(select 1) as "check"`),
  ];

  for (const itemType of new Set(cards.map((card) => card.itemType))) {
    const [kept, dropped] = cards
      .filter((card) => card.itemType === itemType)
      .sort((a, b) => b.reps - a.reps || ids.indexOf(a.itemId) - ids.indexOf(b.itemId));
    if (dropped) {
      queries.push(
        db.update(reviewLogs).set({ cardId: kept.id }).where(eq(reviewLogs.cardId, dropped.id)),
        db.delete(fsrsCards).where(eq(fsrsCards.id, dropped.id)),
      );
    }
    const { due } = itemType === "vocab" ? await applyStruggleBoost(rowToFsrsCardDto(kept), now) : kept;
    queries.push(
      db.update(fsrsCards).set({ itemId: wordId, due: new Date(due), updatedAt: now }).where(eq(fsrsCards.id, kept.id)),
    );
  }

  const linked = alias(lessonItems, "linked");
  const linksOfInflected = and(
    eq(lessonItems.userId, userId),
    eq(lessonItems.itemType, "vocab"),
    eq(lessonItems.itemId, inflectedId),
  );
  const alreadyLinked = db
    .select({ id: linked.id })
    .from(linked)
    .where(and(eq(linked.lessonId, lessonItems.lessonId), eq(linked.itemType, "vocab"), eq(linked.itemId, wordId)));

  const saved = withoutPlaceholders(word.row);
  const isExplained = hasSavedMeaning(saved);
  const added: VocabRow = { ...withoutPlaceholders(inflected.row), ...(isExplained ? {} : explained) };
  const sentences = new Set(saved.sourceContexts.map(({ sentence }) => sentence.trim().toLowerCase()));

  queries.push(
    db.update(lessonItems).set({ itemId: wordId }).where(and(linksOfInflected, notExists(alreadyLinked))),
    db.delete(lessonItems).where(linksOfInflected),
    db
      .update(vocabItems)
      .set({
        ...(isExplained
          ? {}
          : { primaryMeaningAr: added.primaryMeaningAr, type: added.type, embedding: added.embedding }),
        nuanceAr: saved.nuanceAr || added.nuanceAr,
        ipa: saved.ipa || added.ipa,
        mnemonicAr: saved.mnemonicAr || added.mnemonicAr,
        cefrLevel: saved.cefrLevel ?? added.cefrLevel,
        allMeanings: saved.allMeanings.length > 0 ? saved.allMeanings : added.allMeanings,
        examples: mergeExamples(saved.examples, added.examples),
        sourceContexts: [
          ...saved.sourceContexts,
          ...added.sourceContexts.filter(({ sentence }) => !sentences.has(sentence.trim().toLowerCase())),
        ],
        tags: [...new Set([...saved.tags, ...added.tags])],
        lookupStruggleCount: saved.lookupStruggleCount + added.lookupStruggleCount + 1,
        updatedAt: nextUpdatedAt(now),
      })
      .where(eq(vocabItems.id, wordId)),
    db.delete(vocabItems).where(eq(vocabItems.id, inflectedId)),
  );

  try {
    await db.batch(queries as unknown as BatchQueries);
    return true;
  } catch (error) {
    if (isPgError(error, DIVISION_BY_ZERO)) return false;
    throw error;
  }
}
