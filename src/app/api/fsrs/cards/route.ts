import { asc, eq } from "drizzle-orm";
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

  let cards: FsrsCardDto[];
  let vocabMap = new Map<string, VocabItemDto>();
  let grammarMap = new Map<string, GrammarNoteDto>();

  if (!isDatabaseConfigured()) {
    const store = getDemoStore();
    cards = [...store.cards].sort(
      (a, b) => new Date(a.due).getTime() - new Date(b.due).getTime(),
    );
    vocabMap = new Map(store.vocab.map((item) => [item.id, item]));
    grammarMap = new Map(store.grammar.map((note) => [note.id, note]));
  } else {
    const db = getDb();
    const [cardRows, vocabRows, grammarRows] = await Promise.all([
      db
        .select()
        .from(schema.fsrsCards)
        .where(eq(schema.fsrsCards.userId, user.id))
        .orderBy(asc(schema.fsrsCards.due)),
      db
        .select()
        .from(schema.vocabItems)
        .where(eq(schema.vocabItems.userId, user.id)),
      db.select().from(schema.grammarNotes),
    ]);

    cards = cardRows.map(rowToFsrsCardDto);
    vocabMap = new Map(vocabRows.map((row) => [row.id, rowToVocabDto(row)]));
    grammarMap = new Map(
      grammarRows.map((row) => [row.id, rowToGrammarDto(row)]),
    );
  }

  const dueOnly = cards.filter((card) => new Date(card.due).getTime() <= nowMs);
  const targetCards = includeAll ? cards : dueOnly;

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
      totalDue: dueOnly.length,
      totalCards: cards.length,
    },
    { status: 200 },
  );
}
