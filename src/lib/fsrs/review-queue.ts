import "server-only";
import { and, asc, count, eq, inArray, isNull, lte, or } from "drizzle-orm";
import { courseCardKey, getScopedCardKeys } from "@/lib/courses/store";
import {
  getDb,
  rowToFsrsCardDto,
  rowToGrammarDto,
  rowToVocabDto,
  schema,
} from "@/lib/db";
import { DEFAULT_REVIEW_SETTINGS, applyDailyNewLimit } from "@/lib/fsrs/daily-limit";
import { putNewCardsInOrder } from "@/lib/fsrs/new-card-order-db";
import { getDailyPacing, getReviewSettings } from "@/lib/fsrs/review-settings";
import { previewReviewIntervals } from "@/lib/fsrs/scheduler";
import { baseItemType, isVocabCardType } from "@/lib/fsrs/siblings";
import type {
  FsrsCardDto,
  FsrsDueCardView,
  GrammarNoteDto,
  VocabItemDto,
} from "@/lib/types/domain";

/**
 * The learner's review queue: due cards with their word or rule and 4-rating interval previews.
 * With lessonId or courseId, only that lesson's/course's cards are returned and counted; null
 * when there is no such lesson or course. Due-only loads introduce at most the learner's daily
 * new-card limit, in the order of `lib/fsrs/new-card-order`; the rest wait for the next days
 * (`newHeldBack`). `includeAll` (practice
 * everything) ignores the limit. `skipListening` leaves out cards that must be heard.
 */
export async function loadReviewQueue(
  userId: string,
  options: { timeZone: string; includeAll?: boolean; lessonId?: string; courseId?: string; skipListening?: boolean },
) {
  const { timeZone, includeAll = false, lessonId, courseId, skipListening = false } = options;
  const now = new Date();
  const nowMs = now.getTime();
  const [scope, pacing] = await Promise.all([
    lessonId || courseId
      ? getScopedCardKeys(userId, { lessonId, courseId })
      : Promise.resolve(null),
    // Practice-all ignores the daily limit, so it only needs the session size and must not
    // fail when today's count can't be read.
    includeAll
      ? getReviewSettings(userId)
          .catch(() => DEFAULT_REVIEW_SETTINGS)
          .then((settings) => ({ settings, newLeft: Number.POSITIVE_INFINITY, dayStart: now }))
      : getDailyPacing(userId, timeZone, now),
  ]);
  if ((lessonId || courseId) && !scope) {
    return null;
  }
  const inScope = (card: FsrsCardDto) =>
    !scope || scope.keys.has(courseCardKey(baseItemType(card.itemType), card.itemId));
  let newHeldBack = 0;
  /** Keeps all due reviews and only today's allowed new cards (practice-all keeps every card). */
  const limitDue = async (cards: FsrsCardDto[]) => {
    const wanted = (list: FsrsCardDto[]) =>
      skipListening ? list.filter((card) => card.itemType !== "vocab_listen") : list;
    if (includeAll) return wanted(cards);
    const ordered =
      pacing.newLeft > 0
        ? await putNewCardsInOrder(userId, cards, { dayStart: pacing.dayStart, lessonId, courseId }).catch(
            (error: unknown) => {
              // The order is an extra: without it, due reviews and new cards by date still load.
              console.error("[review-queue] new cards could not be ordered", error);
              return cards;
            },
          )
        : cards;
    // Left out only after ordering, so the other cards come in the same order with or without
    // listening, and before the limit, so they don't use up the day's places.
    const limited = applyDailyNewLimit(wanted(ordered), (card) => card.state, pacing.newLeft);
    newHeldBack = limited.newHeldBack;
    return limited.cards;
  };

  let targetCards: FsrsCardDto[];
  let totalDue = 0;
  let totalCards = 0;
  let vocabMap = new Map<string, VocabItemDto>();
  let grammarMap = new Map<string, GrammarNoteDto>();

  const db = getDb();
  const targetCondition = includeAll
    ? eq(schema.fsrsCards.userId, userId)
    : and(eq(schema.fsrsCards.userId, userId), lte(schema.fsrsCards.due, now));

  if (scope) {
    // Course scopes are small; load the user's cards and keep the ones in scope.
    const scopedRows = await db
      .select()
      .from(schema.fsrsCards)
      .where(eq(schema.fsrsCards.userId, userId))
      .orderBy(asc(schema.fsrsCards.due));
    const scoped = scopedRows.map(rowToFsrsCardDto).filter(inScope);
    const dueScoped = await limitDue(
      scoped.filter((card) => new Date(card.due).getTime() <= nowMs),
    );
    targetCards = includeAll ? scoped : dueScoped;
    totalCards = scoped.length;
    totalDue = dueScoped.length;
  } else {
    const [targetCardRows, totalCountRows, dueCountRows] = await Promise.all([
      db
        .select()
        .from(schema.fsrsCards)
        .where(targetCondition)
        .orderBy(asc(schema.fsrsCards.due)),
      db
        .select({ value: count() })
        .from(schema.fsrsCards)
        .where(eq(schema.fsrsCards.userId, userId)),
      includeAll
        ? db
            .select({ value: count() })
            .from(schema.fsrsCards)
            .where(
              and(
                eq(schema.fsrsCards.userId, userId),
                lte(schema.fsrsCards.due, now),
              ),
            )
        : Promise.resolve(null),
    ]);
    targetCards = await limitDue(targetCardRows.map(rowToFsrsCardDto));
    totalCards = Number(totalCountRows[0]?.value ?? targetCards.length);
    totalDue = includeAll
      ? Number(dueCountRows?.[0]?.value ?? 0)
      : targetCards.length;
  }

  const vocabIds = Array.from(
    new Set(
      targetCards
        .filter((card) => isVocabCardType(card.itemType))
        .map((card) => card.itemId),
    ),
  );
  const grammarIds = Array.from(
    new Set(
      targetCards
        .filter((card) => card.itemType === "grammar")
        .map((card) => card.itemId),
    ),
  );

  const [vocabRows, grammarRows] = await Promise.all([
    vocabIds.length > 0
      ? db
          .select()
          .from(schema.vocabItems)
          .where(
            and(
              eq(schema.vocabItems.userId, userId),
              inArray(schema.vocabItems.id, vocabIds),
            ),
          )
      : Promise.resolve([]),
    grammarIds.length > 0
      ? db
          .select()
          .from(schema.grammarNotes)
          .where(
            and(
              inArray(schema.grammarNotes.id, grammarIds),
              or(
                eq(schema.grammarNotes.userId, userId),
                isNull(schema.grammarNotes.userId),
              ),
            ),
          )
      : Promise.resolve([]),
  ]);

  vocabMap = new Map(vocabRows.map((row) => [row.id, rowToVocabDto(row)]));
  grammarMap = new Map(
    grammarRows.map((row) => [row.id, rowToGrammarDto(row)]),
  );

  const dueCards: FsrsDueCardView[] = await Promise.all(
    targetCards.map(async (card) => {
      const previewIntervals = await previewReviewIntervals(card, now);
      return {
        card,
        ...(isVocabCardType(card.itemType)
          ? { vocab: vocabMap.get(card.itemId) }
          : {}),
        ...(card.itemType === "grammar"
          ? { grammar: grammarMap.get(card.itemId) }
          : {}),
        previewIntervals,
      };
    }),
  );

  return {
    dueCards,
    totalDue,
    totalCards,
    newHeldBack,
    newCardsPerDay: pacing.settings.newCardsPerDay,
    sessionSize: pacing.settings.sessionSize,
    ...(scope ? { scopeLabel: scope.label } : {}),
  };
}
