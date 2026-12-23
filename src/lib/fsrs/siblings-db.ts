import "server-only";
import { and, eq, exists, inArray, sql } from "drizzle-orm";
import { State } from "ts-fsrs";
import { getDb, schema } from "@/lib/db";
import type { FsrsCardDto } from "@/lib/types/domain";
import {
  LISTENABLE_VOCAB_TYPES,
  siblingFirstDue,
  type VocabSiblingType,
} from "./siblings";

type Db = ReturnType<typeof getDb>;

/**
 * One `INSERT ... SELECT ... ON CONFLICT DO NOTHING` per sibling kind, ready for
 * `db.batch`. The row is only inserted when the word still exists, belongs to the user,
 * and (for listening) is a type worth hearing; an existing sibling is left untouched,
 * so it is safe to run on every review of a graduated card. Run it after the card's update:
 * the saved card must have graduated, so a review that lost to another one adds nothing.
 */
export function siblingInsertStatements(
  db: Db,
  reviewed: Pick<FsrsCardDto, "userId" | "itemId">,
  now: Date,
) {
  const build = (itemType: VocabSiblingType) => {
    const conditions = [
      eq(schema.vocabItems.id, reviewed.itemId),
      eq(schema.vocabItems.userId, reviewed.userId),
      exists(
        db
          .select({ id: schema.fsrsCards.id })
          .from(schema.fsrsCards)
          .where(
            and(
              eq(schema.fsrsCards.userId, reviewed.userId),
              eq(schema.fsrsCards.itemType, "vocab"),
              eq(schema.fsrsCards.itemId, reviewed.itemId),
              eq(schema.fsrsCards.state, State.Review),
            ),
          ),
      ),
    ];
    if (itemType === "vocab_listen") {
      conditions.push(inArray(schema.vocabItems.type, [...LISTENABLE_VOCAB_TYPES]));
    }
    return db
      .insert(schema.fsrsCards)
      .select((qb) =>
        qb
          .select({
            id: sql<string>`${crypto.randomUUID()}`.as("id"),
            userId: schema.vocabItems.userId,
            itemType: sql<VocabSiblingType>`${itemType}`.as("item_type"),
            itemId: schema.vocabItems.id,
            state: sql<number>`0`.as("state"),
            due: sql<Date>`${siblingFirstDue(itemType, now).toISOString()}::timestamp`.as("due"),
            stability: sql<number>`0`.as("stability"),
            difficulty: sql<number>`0`.as("difficulty"),
            elapsedDays: sql<number>`0`.as("elapsed_days"),
            scheduledDays: sql<number>`0`.as("scheduled_days"),
            reps: sql<number>`0`.as("reps"),
            lapses: sql<number>`0`.as("lapses"),
            lastReview: sql<Date | null>`null`.as("last_review"),
            createdAt: sql<Date>`${now.toISOString()}::timestamp`.as("created_at"),
            updatedAt: sql<Date>`${now.toISOString()}::timestamp`.as("updated_at"),
          })
          .from(schema.vocabItems)
          .where(and(...conditions)),
      )
      .onConflictDoNothing();
  };
  return [build("vocab_reverse"), build("vocab_listen")] as const;
}
