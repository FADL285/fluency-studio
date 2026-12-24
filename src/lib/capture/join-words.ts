import "server-only";
import { and, eq, exists, inArray, notExists, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { withoutPlaceholders } from "@/lib/ai/placeholder";
import type { BatchQueries } from "@/lib/capture/save-words";
import { nextUpdatedAt } from "@/lib/capture/vocab-text";
import { getDb, rowToFsrsCardDto, schema } from "@/lib/db";
import { mergeExamples } from "@/lib/fsrs/dedup";
import { applyStruggleBoost } from "@/lib/fsrs/scheduler";

const { vocabItems, fsrsCards, reviewLogs, lessonItems } = schema;
type VocabRow = typeof vocabItems.$inferSelect;

/**
 * Joins `inflected`, a word that was waiting for its explanation, into `word`, the same word
 * already saved under its dictionary form. It counts as saving `word` again: contexts, tags,
 * examples and lessons are added and the review moves closer. Of two review cards, the one with more reviews
 * behind it stays, with the logged reviews of both.
 *
 * Does nothing, and returns false, if `inflected` changed after `readVersion` (its `updated_at` as text).
 */
export async function joinWords(
  { inflected, readVersion, word }: { inflected: VocabRow; readVersion: string; word: VocabRow },
  now = new Date(),
): Promise<boolean> {
  const db = getDb();
  const { userId } = word;
  const ids = [word.id, inflected.id];
  const cards = await db
    .select()
    .from(fsrsCards)
    .where(
      and(
        eq(fsrsCards.userId, userId),
        inArray(fsrsCards.itemId, ids),
        inArray(fsrsCards.itemType, ["vocab", "vocab_reverse", "vocab_listen"]),
      ),
    );

  const waiting = and(eq(vocabItems.id, inflected.id), sql`${vocabItems.updatedAt}::text = ${readVersion}`);
  // Every write checks this, and the row itself goes last, so the batch lands whole or not at all.
  const stillWaiting = exists(db.select({ id: vocabItems.id }).from(vocabItems).where(waiting));

  const queries: BatchQueries[number][] = [];
  for (const itemType of new Set(cards.map((card) => card.itemType))) {
    const [kept, dropped] = cards
      .filter((card) => card.itemType === itemType)
      .sort((a, b) => b.reps - a.reps || ids.indexOf(a.itemId) - ids.indexOf(b.itemId));
    if (dropped) {
      queries.push(
        db.update(reviewLogs).set({ cardId: kept.id }).where(and(eq(reviewLogs.cardId, dropped.id), stillWaiting)),
        db.delete(fsrsCards).where(and(eq(fsrsCards.id, dropped.id), stillWaiting)),
      );
    }
    const boosted = itemType === "vocab" ? await applyStruggleBoost(rowToFsrsCardDto(kept), now) : null;
    queries.push(
      db
        .update(fsrsCards)
        .set({
          itemId: word.id,
          // A review since the read has already set a new due date: keep it.
          ...(boosted
            ? {
                due: sql`case when ${fsrsCards.reps} = ${kept.reps} then ${sql.param(new Date(boosted.due), fsrsCards.due)}::timestamp else ${fsrsCards.due} end`,
              }
            : {}),
        })
        .where(and(eq(fsrsCards.id, kept.id), stillWaiting)),
    );
  }

  const linked = alias(lessonItems, "linked");
  const ofInflected = and(
    eq(lessonItems.userId, userId),
    eq(lessonItems.itemType, "vocab"),
    eq(lessonItems.itemId, inflected.id),
    stillWaiting,
  );
  const sentences = new Set(word.sourceContexts.map(({ sentence }) => sentence.trim().toLowerCase()));
  const contexts = inflected.sourceContexts.filter(({ sentence }) => !sentences.has(sentence.trim().toLowerCase()));
  const tags = inflected.tags.filter((tag) => !word.tags.includes(tag));
  const examples = mergeExamples(word.examples, withoutPlaceholders(inflected).examples).slice(word.examples.length);
  queries.push(
    db
      .update(lessonItems)
      .set({ itemId: word.id })
      .where(
        and(
          ofInflected,
          notExists(
            db
              .select({ id: linked.id })
              .from(linked)
              .where(
                and(
                  eq(linked.lessonId, lessonItems.lessonId),
                  eq(linked.itemType, "vocab"),
                  eq(linked.itemId, word.id),
                ),
              ),
          ),
        ),
      ),
    db.delete(lessonItems).where(ofInflected),
    db
      .update(vocabItems)
      .set({
        sourceContexts: sql`${vocabItems.sourceContexts} || ${sql.param(contexts, vocabItems.sourceContexts)}`,
        tags: sql`${vocabItems.tags} || ${sql.param(tags, vocabItems.tags)}`,
        // Details the learner saved with it, before it had a meaning.
        examples: sql`${vocabItems.examples} || ${sql.param(examples, vocabItems.examples)}`,
        mnemonicAr: sql`coalesce(${vocabItems.mnemonicAr}, ${inflected.mnemonicAr})`,
        lookupStruggleCount: sql`${vocabItems.lookupStruggleCount} + ${inflected.lookupStruggleCount + 1}`,
        updatedAt: nextUpdatedAt(now),
      })
      .where(and(eq(vocabItems.id, word.id), stillWaiting)),
  );
  const removed = db.delete(vocabItems).where(waiting).returning({ id: vocabItems.id });
  const results = await db.batch([...queries, removed] as unknown as BatchQueries);
  return (results.at(-1) as { id: string }[]).length > 0;
}
