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
import { getDemoStore } from "@/lib/demo/store";
import { previewReviewIntervals } from "@/lib/fsrs/scheduler";
import type {
  FsrsCardDto,
  FsrsDueCardView,
  GrammarNoteDto,
  VocabItemDto,
} from "@/lib/types/domain";

/**
 * GET /api/fsrs/cards?includeAll=false
 * Returns due FSRS cards hydrated with vocab/grammar payloads and 4-rating interval previews.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const includeAll = searchParams.get("includeAll") === "true";
  const now = new Date();
  const nowMs = now.getTime();

  let targetCards: FsrsCardDto[];
  let totalDue = 0;
  let totalCards = 0;
  let vocabMap = new Map<string, VocabItemDto>();
  let grammarMap = new Map<string, GrammarNoteDto>();

  if (!isDatabaseConfigured()) {
    const store = getDemoStore();
    const sorted = [...store.cards].sort(
      (a, b) => new Date(a.due).getTime() - new Date(b.due).getTime(),
    );
    const dueOnly = sorted.filter(
      (card) => new Date(card.due).getTime() <= nowMs,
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

    targetCards = targetCardRows.map(rowToFsrsCardDto);
    totalCards = Number(totalCountRows[0]?.value ?? targetCards.length);
    totalDue = includeAll
      ? Number(dueCountRows?.[0]?.value ?? 0)
      : targetCards.length;

    const vocabIds = Array.from(
      new Set(
        targetCards
          .filter((card) => card.itemType === "vocab")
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
        ...(card.itemType === "vocab" ? { vocab: vocabMap.get(card.itemId) } : {}),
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
    },
    { status: 200 },
  );
}
