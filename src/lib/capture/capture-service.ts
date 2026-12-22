import "server-only";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import { classifyCapturedContent } from "@/lib/ai/client";
import { generateEmbedding768 } from "@/lib/ai/embeddings";
import {
  getDb,
  isDatabaseConfigured,
  rowToFsrsCardDto,
  rowToGrammarDto,
  rowToVocabDto,
  schema,
} from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";
import {
  mergeOrCreateVocabItem,
  type IncomingVocabPayload,
} from "@/lib/fsrs/dedup";
import { applyStruggleBoost, createInitialFsrsCard } from "@/lib/fsrs/scheduler";
import type {
  CaptureResponse,
  CefrLevel,
  FsrsCardDto,
  GrammarNoteDto,
  VocabItemDto,
} from "@/lib/types/domain";

function mergeTags(base: string[] = [], extra: string[] = []): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of [...base, ...extra]) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}

/**
 * Persists or deduplicates an enriched vocabulary payload and creates/boosts its FSRS card
 * across either Demo Store or Live Neon Postgres.
 */
async function persistVocabWithFsrs(params: {
  userId: string;
  incoming: IncomingVocabPayload;
  now?: Date;
}): Promise<CaptureResponse> {
  const now = params.now ?? new Date();
  const { userId, incoming } = params;

  if (!isDatabaseConfigured()) {
    const store = getDemoStore();
    const merged = await mergeOrCreateVocabItem({
      existingItems: store.vocab,
      incoming,
      userId,
      now,
    });

    let card: FsrsCardDto;

    if (merged.status === "created") {
      store.vocab.unshift(merged.item);
      card = await createInitialFsrsCard({
        id: crypto.randomUUID(),
        userId,
        itemType: "vocab",
        itemId: merged.item.id,
        now,
      });
      store.cards.unshift(card);
    } else {
      const idx = store.vocab.findIndex((item) => item.id === merged.item.id);
      if (idx >= 0) {
        store.vocab[idx] = merged.item;
      }

      const cardIdx = store.cards.findIndex(
        (c) => c.itemType === "vocab" && c.itemId === merged.item.id,
      );
      if (cardIdx >= 0) {
        card = await applyStruggleBoost(store.cards[cardIdx], now);
        store.cards[cardIdx] = card;
      } else {
        card = await createInitialFsrsCard({
          id: crypto.randomUUID(),
          userId,
          itemType: "vocab",
          itemId: merged.item.id,
          now,
        });
        store.cards.unshift(card);
      }
    }

    return {
      status: merged.status,
      item: merged.item,
      card,
      toastMessage: merged.toastMessage,
    };
  }

  const db = getDb();
  const existingRows = await db
    .select()
    .from(schema.vocabItems)
    .where(eq(schema.vocabItems.userId, userId));
  const existingItems = existingRows.map(rowToVocabDto);

  const merged = await mergeOrCreateVocabItem({
    existingItems,
    incoming,
    userId,
    now,
  });

  let card: FsrsCardDto;

  if (merged.status === "created") {
    const embedding = await generateEmbedding768(
      `${merged.item.term} — ${merged.item.primaryMeaningAr}`,
    );

    await db.insert(schema.vocabItems).values({
      id: merged.item.id,
      userId,
      term: merged.item.term,
      normalizedLemma: merged.item.normalizedLemma,
      type: merged.item.type,
      register: merged.item.register,
      region: merged.item.region,
      ipa: merged.item.ipa,
      primaryMeaningAr: merged.item.primaryMeaningAr,
      allMeanings: merged.item.allMeanings,
      nuanceAr: merged.item.nuanceAr,
      mnemonicAr: merged.item.mnemonicAr,
      examples: merged.item.examples,
      cefrLevel: merged.item.cefrLevel,
      tags: merged.item.tags,
      sourceType: merged.item.sourceType,
      sourceUrl: merged.item.sourceUrl,
      sourceContexts: merged.item.sourceContexts,
      lookupStruggleCount: merged.item.lookupStruggleCount,
      embedding,
      createdAt: now,
      updatedAt: now,
    });

    card = await createInitialFsrsCard({
      id: crypto.randomUUID(),
      userId,
      itemType: "vocab",
      itemId: merged.item.id,
      now,
    });

    await db.insert(schema.fsrsCards).values({
      id: card.id,
      userId,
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
    });
  } else {
    await db
      .update(schema.vocabItems)
      .set({
        sourceContexts: merged.item.sourceContexts,
        tags: merged.item.tags,
        lookupStruggleCount: merged.item.lookupStruggleCount,
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.vocabItems.id, merged.item.id),
          eq(schema.vocabItems.userId, userId),
        ),
      );

    const [existingCardRow] = await db
      .select()
      .from(schema.fsrsCards)
      .where(
        and(
          eq(schema.fsrsCards.userId, userId),
          eq(schema.fsrsCards.itemType, "vocab"),
          eq(schema.fsrsCards.itemId, merged.item.id),
        ),
      )
      .limit(1);

    if (existingCardRow) {
      card = await applyStruggleBoost(rowToFsrsCardDto(existingCardRow), now);
      await db
        .update(schema.fsrsCards)
        .set({ due: new Date(card.due), updatedAt: now })
        .where(eq(schema.fsrsCards.id, card.id));
    } else {
      card = await createInitialFsrsCard({
        id: crypto.randomUUID(),
        userId,
        itemType: "vocab",
        itemId: merged.item.id,
        now,
      });
      await db.insert(schema.fsrsCards).values({
        id: card.id,
        userId,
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
      });
    }
  }

  return {
    status: merged.status,
    item: merged.item,
    card,
    toastMessage: merged.toastMessage,
  };
}

/**
 * Classifies raw captured content with AI/Egyptian-dict enrichment, then persists and schedules FSRS.
 */
export async function captureAndSchedule(params: {
  userId: string;
  text?: string;
  url?: string;
  contextSentence?: string;
  sourceType?: string;
  timestampSec?: number;
  tags?: string[];
  meaningArOverride?: string;
}): Promise<CaptureResponse> {
  const sourceType = params.sourceType?.trim() || "manual";
  const enriched = await classifyCapturedContent({
    text: params.text,
    url: params.url,
    contextSentence: params.contextSentence,
    sourceType,
  });

  const incoming: IncomingVocabPayload = {
    ...enriched,
    ...(params.meaningArOverride
      ? { primaryMeaningAr: params.meaningArOverride }
      : {}),
    sourceType,
    sourceUrl: params.url ?? enriched.sourceUrl ?? null,
    contextSentence: params.contextSentence ?? enriched.contextSentence,
    timestampSec: params.timestampSec,
    tags: mergeTags(enriched.tags, params.tags),
  };

  return persistVocabWithFsrs({
    userId: params.userId,
    incoming,
  });
}

/**
 * Loads all vocabulary items and grammar notes for a user (for search, export, and MCP tools).
 */
export async function loadUserVaultSnapshot(userId: string): Promise<{
  vocab: VocabItemDto[];
  grammar: GrammarNoteDto[];
  cards: FsrsCardDto[];
}> {
  if (!isDatabaseConfigured()) {
    const store = getDemoStore();
    return {
      vocab: [...store.vocab],
      grammar: [...store.grammar],
      cards: [...store.cards],
    };
  }

  const db = getDb();
  const [vocabRows, grammarRows, cardRows] = await Promise.all([
    db
      .select()
      .from(schema.vocabItems)
      .where(eq(schema.vocabItems.userId, userId))
      .orderBy(desc(schema.vocabItems.updatedAt)),
    db
      .select()
      .from(schema.grammarNotes)
      .where(
        or(
          eq(schema.grammarNotes.userId, userId),
          isNull(schema.grammarNotes.userId),
        ),
      )
      .orderBy(desc(schema.grammarNotes.createdAt)),
    db
      .select()
      .from(schema.fsrsCards)
      .where(eq(schema.fsrsCards.userId, userId)),
  ]);

  return {
    vocab: vocabRows.map(rowToVocabDto),
    grammar:
      grammarRows.length > 0
        ? grammarRows.map(rowToGrammarDto)
        : [...getDemoStore().grammar],
    cards: cardRows.map(rowToFsrsCardDto),
  };
}

/**
 * Logs a grammar or speaking mistake and creates/updates a correction FSRS item.
 */
export async function logGrammarMistakeWithFsrs(params: {
  userId: string;
  userSentence: string;
  correctedSentence: string;
  explanationAr?: string;
  errorType?: "grammar" | "vocab" | "phrasing" | "pronunciation";
}): Promise<{
  correctionId: string;
  capture: CaptureResponse;
}> {
  const now = new Date();
  const errorType = params.errorType ?? "grammar";
  const explanationAr =
    params.explanationAr?.trim() ||
    `الأصح نقول "${params.correctedSentence}" بدل "${params.userSentence}" عشان الجملة تطلع طبيعية ومظبوطة.`;

  const correctionId = crypto.randomUUID();

  if (isDatabaseConfigured()) {
    const db = getDb();
    await db.insert(schema.speakingCorrections).values({
      id: correctionId,
      sessionId: null,
      userId: params.userId,
      userSentence: params.userSentence,
      correctedSentence: params.correctedSentence,
      errorType,
      explanationAr,
      severity: "medium",
      createdAt: now,
    });
  }

  const capture = await persistVocabWithFsrs({
    userId: params.userId,
    now,
    incoming: {
      term: params.correctedSentence,
      type: "correction",
      register: "work_safe",
      region: "Both",
      primaryMeaningAr: explanationAr,
      nuanceAr: `النسخة اللي اتقالت قبل التصحيح: "${params.userSentence}"`,
      examples: [
        {
          sentenceEn: params.correctedSentence,
          meaningAr: explanationAr,
          contextTag: "everyday",
        },
      ],
      cefrLevel: "B2",
      tags: ["correction", errorType, "mcp"],
      sourceType: "speaking",
      contextSentence: `Mistake: "${params.userSentence}" → Better: "${params.correctedSentence}"`,
    },
  });

  return { correctionId, capture };
}

/**
 * Searches vocabulary and grammar study notes for MCP and in-app search.
 */
export async function searchStudyNotesForUser(params: {
  userId: string;
  query: string;
  limit?: number;
  cefrLevel?: CefrLevel;
}) {
  const limit = params.limit ?? 10;
  const q = params.query.trim().toLowerCase();
  const snapshot = await loadUserVaultSnapshot(params.userId);

  const vocabMatches = snapshot.vocab
    .filter((item) => {
      if (params.cefrLevel && item.cefrLevel !== params.cefrLevel) return false;
      const haystack = [
        item.term,
        item.normalizedLemma,
        item.primaryMeaningAr,
        item.nuanceAr ?? "",
        ...item.tags,
        ...item.examples.map((e) => `${e.sentenceEn} ${e.meaningAr}`),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    })
    .slice(0, limit);

  const grammarMatches = snapshot.grammar
    .filter((note) => {
      if (params.cefrLevel && note.cefrLevel !== params.cefrLevel) return false;
      const haystack = [
        note.title,
        note.explanationAr,
        note.commonMistakesAr,
        ...note.examples.map((e) => `${e.sentenceEn} ${e.meaningAr}`),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    })
    .slice(0, limit);

  return { vocabMatches, grammarMatches };
}
