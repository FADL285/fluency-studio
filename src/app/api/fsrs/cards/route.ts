import { and, asc, count, eq, inArray, isNull, lte, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import {
  getDb,
  isDatabaseConfigured,
  rowToFsrsCardDto,
  rowToGrammarDto,
  rowToVocabDto,
  schema,
} from "@/lib/db";
import { courseCardKey, getScopedCardKeys } from "@/features/courses/store";
import { getDemoStore } from "@/lib/demo/store";
import {
  DEFAULT_REVIEW_SETTINGS,
  applyDailyNewLimit,
  timeZoneFromRequest,
} from "@/lib/fsrs/daily-limit";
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
 * GET /api/fsrs/cards?includeAll=false&lessonId=&courseId=
 * Returns due FSRS cards hydrated with vocab/grammar payloads and 4-rating interval previews.
 * With lessonId or courseId, only that lesson's/course's cards are returned and counted.
 * Due-only loads introduce at most the learner's daily new-card limit; the rest wait for the
 * next days (`newHeldBack`). `includeAll` (practice everything) ignores the limit.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const includeAll = searchParams.get("includeAll") === "true";
  const lessonId = searchParams.get("lessonId") ?? undefined;
  const courseId = searchParams.get("courseId") ?? undefined;
  const now = new Date();
  const nowMs = now.getTime();
  const [scope, pacing] = await Promise.all([
    lessonId || courseId
      ? getScopedCardKeys(user.id, { lessonId, courseId })
      : Promise.resolve(null),
    // Practice-all ignores the daily limit, so it only needs the session size and must not
    // fail when today's count can't be read.
    includeAll
      ? getReviewSettings(user.id)
          .catch(() => DEFAULT_REVIEW_SETTINGS)
          .then((settings) => ({ settings, newLeft: Number.POSITIVE_INFINITY }))
      : getDailyPacing(user.id, timeZoneFromRequest(request), now),
  ]);
  if ((lessonId || courseId) && !scope) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const inScope = (card: FsrsCardDto) =>
    !scope || scope.keys.has(courseCardKey(baseItemType(card.itemType), card.itemId));
  let newHeldBack = 0;
  /** Keeps all due reviews and only today's allowed new cards (practice-all keeps every card). */
  const limitDue = (cards: FsrsCardDto[]) => {
    if (includeAll) return cards;
    const limited = applyDailyNewLimit(cards, (card) => card.state, pacing.newLeft);
    newHeldBack = limited.newHeldBack;
    return limited.cards;
  };

  let targetCards: FsrsCardDto[];
  let totalDue = 0;
  let totalCards = 0;
  let vocabMap = new Map<string, VocabItemDto>();
  let grammarMap = new Map<string, GrammarNoteDto>();

  if (!isDatabaseConfigured()) {
    const store = getDemoStore();
    const sorted = store.cards.filter(inScope).sort(
      (a, b) => new Date(a.due).getTime() - new Date(b.due).getTime(),
    );
    const dueOnly = limitDue(
      sorted.filter((card) => new Date(card.due).getTime() <= nowMs),
    );
    totalDue = dueOnly.length;
    totalCards = sorted.length;
    targetCards = includeAll ? sorted : dueOnly;
    vocabMap = new Map(store.vocab.map((item) => [item.id, item]));
    grammarMap = new Map(store.grammar.map((note) => [note.id, note]));
  } else {
    const db = getDb();
    const targetCondition = includeAll
      ? eq(schema.fsrsCards.userId, user.id)
      : and(eq(schema.fsrsCards.userId, user.id), lte(schema.fsrsCards.due, now));

    if (scope) {
      // Course scopes are small; load the user's cards and keep the ones in scope.
      const scopedRows = await db
        .select()
        .from(schema.fsrsCards)
        .where(eq(schema.fsrsCards.userId, user.id))
        .orderBy(asc(schema.fsrsCards.due));
      const scoped = scopedRows.map(rowToFsrsCardDto).filter(inScope);
      const dueScoped = limitDue(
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
          .where(eq(schema.fsrsCards.userId, user.id)),
        includeAll
          ? db
              .select({ value: count() })
              .from(schema.fsrsCards)
              .where(
                and(
                  eq(schema.fsrsCards.userId, user.id),
                  lte(schema.fsrsCards.due, now),
                ),
              )
          : Promise.resolve(null),
      ]);
      targetCards = limitDue(targetCardRows.map(rowToFsrsCardDto));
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
                eq(schema.vocabItems.userId, user.id),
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
                  eq(schema.grammarNotes.userId, user.id),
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
  }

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

  return NextResponse.json(
    {
      dueCards,
      totalDue,
      totalCards,
      newHeldBack,
      newCardsPerDay: pacing.settings.newCardsPerDay,
      sessionSize: pacing.settings.sessionSize,
      ...(scope ? { scopeLabel: scope.label } : {}),
    },
    { status: 200 },
  );
}
