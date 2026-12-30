import "server-only";
import { and, eq, gt, or } from "drizzle-orm";
import { State } from "ts-fsrs";
import { findLesson } from "@/lib/courses/store";
import type { LessonQuizResult, QuizItem } from "@/lib/courses/types";
import { getDb, rowToFsrsCardDto, schema } from "@/lib/db";
import { applyStruggleBoost } from "@/lib/fsrs/scheduler";

/** One quiz never counts for more than this, however long the page stayed open. */
export const MAX_QUIZ_SEC = 15 * 60;

export class QuizConflictError extends Error {
  constructor() {
    super("This quiz id already has another result.");
    this.name = "QuizConflictError";
  }
}

interface LessonQuizInput extends LessonQuizResult {
  /** Made by the caller, so sending the same result again never saves it twice. */
  id: string;
  lessonId: string;
  /** Words and rules that were wrong at the first try. */
  missed: QuizItem[];
  durationSec: number;
  /** When it ended, if not now: the day its minutes count on. */
  finishedAt?: Date;
}

/**
 * Saves a finished quiz and brings the next review of what was missed closer. Cards still being
 * learned come back within minutes anyway. Items that aren't
 * in the lesson are ignored. Returns false when this result was saved before, and throws
 * QuizConflictError when its id belongs to another one.
 */
export async function saveLessonQuiz(userId: string, input: LessonQuizInput): Promise<boolean> {
  const { fsrsCards, lessonItems, lessonQuizzes } = schema;
  const db = getDb();
  const lesson = await findLesson(userId, input.lessonId);
  const isSaved = async () => {
    const [saved] = await db.select().from(lessonQuizzes).where(eq(lessonQuizzes.id, input.id));
    if (!saved) return false;
    const isSame =
      saved.userId === userId &&
      saved.lessonId === lesson.id &&
      saved.correct === input.correct &&
      saved.total === input.total;
    if (!isSame) throw new QuizConflictError();
    return true;
  };
  if (await isSaved()) return false;

  const now = new Date();
  const missedCards =
    input.missed.length > 0
      ? await db
          .select({ card: fsrsCards })
          .from(fsrsCards)
          .innerJoin(
            lessonItems,
            and(eq(lessonItems.itemType, fsrsCards.itemType), eq(lessonItems.itemId, fsrsCards.itemId)),
          )
          .where(
            and(
              eq(fsrsCards.userId, userId),
              eq(lessonItems.lessonId, lesson.id),
              eq(fsrsCards.state, State.Review),
              or(
                ...input.missed.map(({ itemType, itemId }) =>
                  and(eq(fsrsCards.itemType, itemType), eq(fsrsCards.itemId, itemId)),
                ),
              ),
            ),
          )
      : [];
  const sooner = await Promise.all(
    missedCards.map(({ card }) => applyStruggleBoost(rowToFsrsCardDto(card), now)),
  );
  const updates = sooner.map(({ id, reps, due }) =>
    db
      .update(fsrsCards)
      .set({ due: new Date(due), updatedAt: now })
      // Only ever closer, and not when a review moved the card meanwhile.
      .where(and(eq(fsrsCards.id, id), eq(fsrsCards.reps, reps), gt(fsrsCards.due, new Date(due)))),
  );

  const insert = db.insert(lessonQuizzes).values({
    id: input.id,
    userId,
    lessonId: lesson.id,
    correct: input.correct,
    total: input.total,
    durationSec: Math.min(MAX_QUIZ_SEC, Math.max(0, Math.round(input.durationSec))),
    createdAt: input.finishedAt ?? now,
  });
  try {
    // Together, so a repeated save moves nothing a second time.
    await db.batch([insert, ...updates]);
    return true;
  } catch (error) {
    if (await isSaved()) return false;
    throw error;
  }
}
