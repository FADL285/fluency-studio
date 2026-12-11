import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { cefrLevelSchema } from "@/features/capture/schemas";
import { classifyCapturedContent } from "@/lib/ai/client";
import { generateEmbedding768 } from "@/lib/ai/embeddings";
import { resolveRequestUser } from "@/lib/auth/session";
import {
  getDb,
  isDatabaseConfigured,
  rowToFsrsCardDto,
  rowToVocabDto,
  schema,
} from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";
import {
  mergeOrCreateVocabItem,
  type IncomingVocabPayload,
} from "@/lib/fsrs/dedup";
import { applyStruggleBoost, createInitialFsrsCard } from "@/lib/fsrs/scheduler";
import type { CaptureResponse, FsrsCardDto, VocabItemDto } from "@/lib/types/domain";

const vocabPostSchema = z
  .object({
    term: z.string().trim().min(1).optional(),
    text: z.string().trim().min(1).optional(),
    url: z.string().trim().url().optional(),
    type: z
      .enum(["word", "idiom", "phrasal_verb", "slang", "correction"])
      .optional(),
    register: z.enum(["formal", "work_safe", "casual_only"]).nullable().optional(),
    region: z.enum(["US", "UK", "Both"]).optional(),
    ipa: z.string().nullable().optional(),
    primaryMeaningAr: z.string().trim().min(1).optional(),
    allMeanings: z
      .array(
        z.object({
          partOfSpeech: z.string(),
          meaningAr: z.string(),
          nuanceAr: z.string().optional(),
          exampleEn: z.string(),
          exampleAr: z.string().optional(),
        }),
      )
      .optional(),
    nuanceAr: z.string().nullable().optional(),
    mnemonicAr: z.string().nullable().optional(),
    examples: z
      .array(
        z.object({
          sentenceEn: z.string(),
          meaningAr: z.string(),
          contextTag: z.enum(["everyday", "tech", "ielts", "slang"]).optional(),
        }),
      )
      .optional(),
    cefrLevel: cefrLevelSchema.nullable().optional(),
    tags: z.array(z.string().trim().min(1)).optional(),
    sourceType: z.string().trim().min(1).optional().default("manual"),
    sourceUrl: z.string().trim().url().nullable().optional(),
    contextSentence: z.string().trim().optional(),
    timestampSec: z.number().nonnegative().optional(),
  })
  .refine((data) => Boolean(data.term || data.text || data.url), {
    message: "Provide 'term', 'text', or 'url' to save a vocabulary item.",
  });

function filterVocabItems(
  items: VocabItemDto[],
  params: { q: string; cefr: string; source: string; tag: string },
): VocabItemDto[] {
  const query = params.q.trim().toLowerCase();
  const cefr = params.cefr.trim().toUpperCase();
  const source = params.source.trim().toLowerCase();
  const tag = params.tag.trim().toLowerCase();

  return items.filter((item) => {
    if (cefr && cefr !== "ALL" && item.cefrLevel !== cefr) {
      return false;
    }
    if (source && source !== "all" && item.sourceType.toLowerCase() !== source) {
      return false;
    }
    if (tag && tag !== "all" && !item.tags.some((t) => t.toLowerCase() === tag)) {
      return false;
    }
    if (query) {
      const haystacks = [
        item.term,
        item.normalizedLemma,
        item.primaryMeaningAr,
        item.nuanceAr ?? "",
        ...item.tags,
        ...item.examples.map((ex) => `${ex.sentenceEn} ${ex.meaningAr}`),
        ...item.sourceContexts.map((ctx) => ctx.sentence),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystacks.includes(query)) {
        return false;
      }
    }
    return true;
  });
}

/**
 * GET /api/vocab?q=...&cefr=...&source=...&tag=...
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const filters = {
    q: searchParams.get("q") ?? "",
    cefr: searchParams.get("cefr") ?? "",
    source: searchParams.get("source") ?? "",
    tag: searchParams.get("tag") ?? "",
  };

  let allItems: VocabItemDto[];
  if (!isDatabaseConfigured()) {
    allItems = [...getDemoStore().vocab].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
  } else {
    const db = getDb();
    const rows = await db
      .select()
      .from(schema.vocabItems)
      .where(eq(schema.vocabItems.userId, user.id))
      .orderBy(desc(schema.vocabItems.updatedAt));
    allItems = rows.map(rowToVocabDto);
  }

  const items = filterVocabItems(allItems, filters);
  return NextResponse.json(
    {
      items,
      total: items.length,
    },
    { status: 200 },
  );
}

/**
 * POST /api/vocab
 * Saves a vocabulary item with lemma deduplication + automatic FSRS card creation or struggle boost.
 */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = vocabPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid vocabulary payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const rawTerm = data.term ?? data.text;
  const effectiveSourceUrl = data.sourceUrl ?? data.url ?? null;

  let incoming: IncomingVocabPayload;
  if (!rawTerm || !data.primaryMeaningAr) {
    const enriched = await classifyCapturedContent({
      text: rawTerm,
      url: effectiveSourceUrl ?? undefined,
      contextSentence: data.contextSentence,
      sourceType: data.sourceType,
    });
    incoming = {
      ...enriched,
      ...(rawTerm ? { term: rawTerm } : {}),
      ...(data.type ? { type: data.type } : {}),
      ...(data.register !== undefined ? { register: data.register } : {}),
      ...(data.region ? { region: data.region } : {}),
      ...(data.ipa !== undefined ? { ipa: data.ipa } : {}),
      ...(data.primaryMeaningAr
        ? { primaryMeaningAr: data.primaryMeaningAr }
        : {}),
      ...(data.allMeanings ? { allMeanings: data.allMeanings } : {}),
      ...(data.nuanceAr !== undefined ? { nuanceAr: data.nuanceAr } : {}),
      ...(data.mnemonicAr !== undefined ? { mnemonicAr: data.mnemonicAr } : {}),
      ...(data.examples ? { examples: data.examples } : {}),
      ...(data.cefrLevel !== undefined ? { cefrLevel: data.cefrLevel } : {}),
      ...(data.tags ? { tags: data.tags } : {}),
      ...(data.timestampSec !== undefined
        ? { timestampSec: data.timestampSec }
        : {}),
      sourceType: data.sourceType,
      sourceUrl: effectiveSourceUrl,
      contextSentence: data.contextSentence,
    };
  } else {
    incoming = {
      term: rawTerm,
      type: data.type,
      register: data.register,
      region: data.region,
      ipa: data.ipa,
      primaryMeaningAr: data.primaryMeaningAr,
      allMeanings: data.allMeanings,
      nuanceAr: data.nuanceAr,
      mnemonicAr: data.mnemonicAr,
      examples: data.examples,
      cefrLevel: data.cefrLevel,
      tags: data.tags,
      sourceType: data.sourceType,
      sourceUrl: effectiveSourceUrl,
      contextSentence: data.contextSentence,
      timestampSec: data.timestampSec,
    };
  }

  const now = new Date();

  if (!isDatabaseConfigured()) {
    const store = getDemoStore();
    const merged = await mergeOrCreateVocabItem({
      existingItems: store.vocab,
      incoming,
      userId: user.id,
      now,
    });

    let card: FsrsCardDto;

    if (merged.status === "created") {
      store.vocab.unshift(merged.item);
      card = await createInitialFsrsCard({
        id: crypto.randomUUID(),
        userId: user.id,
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
          userId: user.id,
          itemType: "vocab",
          itemId: merged.item.id,
          now,
        });
        store.cards.unshift(card);
      }
    }

    const response: CaptureResponse = {
      status: merged.status,
      item: merged.item,
      card,
      toastMessage: merged.toastMessage,
    };
    return NextResponse.json(response, {
      status: merged.status === "created" ? 201 : 200,
    });
  }

  // Live Neon Postgres mode
  const db = getDb();
  const existingRows = await db
    .select()
    .from(schema.vocabItems)
    .where(eq(schema.vocabItems.userId, user.id));
  const existingItems = existingRows.map(rowToVocabDto);

  const merged = await mergeOrCreateVocabItem({
    existingItems,
    incoming,
    userId: user.id,
    now,
  });

  let card: FsrsCardDto;

  if (merged.status === "created") {
    const embedding = await generateEmbedding768(
      `${merged.item.term} — ${merged.item.primaryMeaningAr}`,
    );

    await db.insert(schema.vocabItems).values({
      id: merged.item.id,
      userId: user.id,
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
      userId: user.id,
      itemType: "vocab",
      itemId: merged.item.id,
      now,
    });

    await db.insert(schema.fsrsCards).values({
      id: card.id,
      userId: user.id,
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
          eq(schema.vocabItems.userId, user.id),
        ),
      );

    const [existingCardRow] = await db
      .select()
      .from(schema.fsrsCards)
      .where(
        and(
          eq(schema.fsrsCards.userId, user.id),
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
        userId: user.id,
        itemType: "vocab",
        itemId: merged.item.id,
        now,
      });
      await db.insert(schema.fsrsCards).values({
        id: card.id,
        userId: user.id,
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

  const response: CaptureResponse = {
    status: merged.status,
    item: merged.item,
    card,
    toastMessage: merged.toastMessage,
  };
  return NextResponse.json(response, {
    status: merged.status === "created" ? 201 : 200,
  });
}
