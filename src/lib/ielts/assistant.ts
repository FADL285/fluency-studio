import "server-only";
import { and, cosineDistance, desc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { cosineSimilarity, generateEmbedding768 } from "@/lib/ai/embeddings";
import {
  computeOverallCefr,
  getDb,
  isDatabaseConfigured,
  rowToFsrsCardDto,
  rowToGrammarDto,
  rowToVocabDto,
  schema,
} from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";
import type {
  AssistantMessageDto,
  AssistantSnapshotSummary,
  BenchmarkTestDto,
  IeltsAttemptDto,
  WeaknessInsightDto,
} from "@/lib/ielts/types";
import {
  createSeededAssistantMessages,
  getBenchmarksForUser,
  getIeltsAttemptsForUser,
  getUserIeltsBucket,
  getWeaknessInsightsForUser,
} from "@/lib/ielts/store";
import { getSpeakingOverviewForUser } from "@/lib/speaking/store";
import type {
  CefrLevel,
  FsrsCardDto,
  GrammarNoteDto,
  IeltsTrack,
  VocabItemDto,
} from "@/lib/types/domain";

interface RetrievedRagChunk {
  sourceType: "vocab" | "grammar" | "correction" | "weak_sound" | "ielts";
  id: string;
  label: string;
  snippet: string;
  score: number;
}

export interface LearnerRagContext {
  snapshot: AssistantSnapshotSummary;
  profileCefrBySkill: Record<string, CefrLevel>;
  latestBenchmark: BenchmarkTestDto | null;
  topVocabMatches: Array<VocabItemDto & { similarityScore: number }>;
  topGrammarMatches: Array<GrammarNoteDto & { similarityScore: number }>;
  lapsedOrStruggleVocab: VocabItemDto[];
  recentCorrections: Array<{
    userSentence: string;
    correctedSentence: string;
    explanationAr: string;
    errorType: string;
  }>;
  weakSounds: Array<{
    phonemeOrPattern: string;
    label: string;
    exampleWord: string;
    tipAr: string;
    errorCount: number;
  }>;
  recentIeltsAttempts: IeltsAttemptDto[];
  weaknessInsights: WeaknessInsightDto[];
  retrievedChunks: RetrievedRagChunk[];
}

// ============================================================================
// RAG AI Assistant Store & pgvector Retrieval
// ============================================================================

function scoreLexicalOverlap(query: string, text: string): number {
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9\u0600-\u06FF]+/)
    .filter((t) => t.length >= 2);
  if (tokens.length === 0) return 0;

  const haystack = text.toLowerCase();
  let hits = 0;
  for (const token of tokens) {
    if (haystack.includes(token)) hits += 1;
  }
  return hits / tokens.length;
}

export async function buildRagContextAndRetrieve(
  userId: string,
  query: string,
): Promise<LearnerRagContext> {
  const [
    { benchmarks, dueInfo },
    attempts,
    speakingOverview,
    weaknessData,
  ] = await Promise.all([
    getBenchmarksForUser(userId),
    getIeltsAttemptsForUser(userId),
    getSpeakingOverviewForUser(userId),
    getWeaknessInsightsForUser(userId),
  ]);

  let profileCefrBySkill: Record<string, CefrLevel> = {
    reading: "B2",
    listening: "B2",
    writing: "B1",
    speaking: "B1",
  };
  let targetIeltsBand = 8.0;
  let ieltsTrack: IeltsTrack = "general";
  let allVocab: VocabItemDto[] = [];
  let allGrammar: GrammarNoteDto[] = [];
  let allCards: FsrsCardDto[] = [];
  let curriculumCompletedCount = 0;
  let curriculumTotalCount = 12;

  const queryEmbedding = await generateEmbedding768(query);
  const pgvectorVocabMatches: Array<VocabItemDto & { similarityScore: number }> = [];
  const pgvectorGrammarMatches: Array<GrammarNoteDto & { similarityScore: number }> = [];

  if (!isDatabaseConfigured()) {
    const demoStore = getDemoStore();
    profileCefrBySkill = demoStore.profile.cefrBySkill;
    targetIeltsBand = demoStore.profile.targetIeltsBand;
    ieltsTrack = demoStore.profile.ieltsTrack;
    allVocab = demoStore.vocab;
    allGrammar = demoStore.grammar;
    allCards = demoStore.cards;
  } else {
    const db = getDb();
    const [profileRows, vocabRows, grammarRows, cardRows] = await Promise.all([
      db
        .select()
        .from(schema.userProfile)
        .where(eq(schema.userProfile.userId, userId))
        .limit(1),
      db
        .select()
        .from(schema.vocabItems)
        .where(eq(schema.vocabItems.userId, userId))
        .orderBy(desc(schema.vocabItems.lookupStruggleCount)),
      db
        .select()
        .from(schema.grammarNotes)
        .where(
          or(
            eq(schema.grammarNotes.userId, userId),
            isNull(schema.grammarNotes.userId),
          ),
        ),
      db
        .select()
        .from(schema.fsrsCards)
        .where(eq(schema.fsrsCards.userId, userId)),
    ]);

    if (profileRows[0]) {
      profileCefrBySkill = profileRows[0].cefrBySkill;
      targetIeltsBand = profileRows[0].targetIeltsBand;
      ieltsTrack = profileRows[0].ieltsTrack;
    }

    allVocab = vocabRows.map(rowToVocabDto);
    allGrammar = grammarRows.map(rowToGrammarDto);
    allCards = cardRows.map(rowToFsrsCardDto);

    try {
      const [unitsRows, progressRows] = await Promise.all([
        db.select({ id: schema.curriculumUnits.id }).from(schema.curriculumUnits),
        db
          .select({ status: schema.curriculumProgress.status })
          .from(schema.curriculumProgress)
          .where(eq(schema.curriculumProgress.userId, userId)),
      ]);
      if (unitsRows.length > 0) {
        curriculumTotalCount = unitsRows.length;
      }
      curriculumCompletedCount = progressRows.filter(
        (p) => p.status === "completed",
      ).length;
    } catch {
      // Curriculum tables optional
    }

    if (queryEmbedding) {
      try {
        const vocabSimilarity = sql<number>`1 - (${cosineDistance(schema.vocabItems.embedding, queryEmbedding)})`;
        const vectorVocabRows = await db
          .select({
            item: schema.vocabItems,
            similarity: vocabSimilarity,
          })
          .from(schema.vocabItems)
          .where(
            and(
              eq(schema.vocabItems.userId, userId),
              isNotNull(schema.vocabItems.embedding),
            ),
          )
          .orderBy((t) => desc(t.similarity))
          .limit(5);

        for (const row of vectorVocabRows) {
          pgvectorVocabMatches.push({
            ...rowToVocabDto(row.item),
            similarityScore: Number(row.similarity) || 0,
          });
        }

        const grammarSimilarity = sql<number>`1 - (${cosineDistance(schema.grammarNotes.embedding, queryEmbedding)})`;
        const vectorGrammarRows = await db
          .select({
            note: schema.grammarNotes,
            similarity: grammarSimilarity,
          })
          .from(schema.grammarNotes)
          .where(
            and(
              or(
                eq(schema.grammarNotes.userId, userId),
                isNull(schema.grammarNotes.userId),
              ),
              isNotNull(schema.grammarNotes.embedding),
            ),
          )
          .orderBy((t) => desc(t.similarity))
          .limit(3);

        for (const row of vectorGrammarRows) {
          pgvectorGrammarMatches.push({
            ...rowToGrammarDto(row.note),
            similarityScore: Number(row.similarity) || 0,
          });
        }
      } catch {
        // Fall back to lexical + struggle ranking if embeddings are absent
      }
    }
  }

  // Hybrid ranking fallback when pgvector returned fewer than 4 items or Demo Mode
  const scoredVocab =
    pgvectorVocabMatches.length > 0
      ? pgvectorVocabMatches
      : allVocab
          .map((item) => {
            const searchable = [
              item.term,
              item.primaryMeaningAr,
              item.nuanceAr ?? "",
              ...item.tags,
              ...item.examples.map((e) => e.sentenceEn),
            ].join(" ");
            const lexical = scoreLexicalOverlap(query, searchable);
            const struggleBoost = Math.min(0.4, item.lookupStruggleCount * 0.12);
            // Incorporate deterministic cosineSimilarity on simple char trigram if needed
            const trigramScore = queryEmbedding
              ? cosineSimilarity(
                  queryEmbedding.slice(0, 16),
                  Array.from({ length: 16 }, (_, idx) =>
                    item.term.charCodeAt(idx % item.term.length) / 255,
                  ),
                ) * 0.1
              : 0;
            return {
              ...item,
              similarityScore:
                Math.round((lexical + struggleBoost + trigramScore) * 1000) / 1000,
            };
          })
          .sort((a, b) => b.similarityScore - a.similarityScore)
          .slice(0, 5);

  const scoredGrammar =
    pgvectorGrammarMatches.length > 0
      ? pgvectorGrammarMatches
      : allGrammar
          .map((note) => {
            const searchable = [
              note.title,
              note.explanationAr,
              note.commonMistakesAr,
              ...note.examples.map((e) => e.sentenceEn),
            ].join(" ");
            return {
              ...note,
              similarityScore: scoreLexicalOverlap(query, searchable),
            };
          })
          .sort((a, b) => b.similarityScore - a.similarityScore)
          .slice(0, 3);

  const nowMs = Date.now();
  const dueCardsCount = allCards.filter(
    (c) => new Date(c.due).getTime() <= nowMs,
  ).length;
  const lapsedCardIds = new Set(
    allCards.filter((c) => c.lapses > 0).map((c) => c.itemId),
  );
  const lapsedOrStruggleVocab = allVocab
    .filter((v) => v.lookupStruggleCount > 0 || lapsedCardIds.has(v.id))
    .sort((a, b) => b.lookupStruggleCount - a.lookupStruggleCount);

  const latestBenchmark = benchmarks[benchmarks.length - 1] ?? null;

  const retrievedChunks: RetrievedRagChunk[] = [
    ...scoredVocab.slice(0, 3).map((v) => ({
      sourceType: "vocab" as const,
      id: v.id,
      label: `Vocab: ${v.term}${v.lookupStruggleCount > 0 ? ` (struggled ${v.lookupStruggleCount}x)` : ""}`,
      snippet: `${v.term} — ${v.primaryMeaningAr}`,
      score: v.similarityScore,
    })),
    ...scoredGrammar.slice(0, 2).map((g) => ({
      sourceType: "grammar" as const,
      id: g.id,
      label: `Grammar: ${g.title}`,
      snippet: g.commonMistakesAr,
      score: g.similarityScore,
    })),
    ...speakingOverview.corrections.slice(0, 2).map((c) => ({
      sourceType: "correction" as const,
      id: c.id,
      label: `Speaking Log: "${c.userSentence.slice(0, 38)}..."`,
      snippet: `${c.userSentence} -> ${c.correctedSentence}`,
      score: 0.7,
    })),
    ...speakingOverview.weakSounds.slice(0, 2).map((w) => ({
      sourceType: "weak_sound" as const,
      id: w.id,
      label: `Weak Sound: ${w.phonemeOrPattern} (${w.errorCount}x)`,
      snippet: `${w.label}: ${w.exampleWord}`,
      score: 0.65,
    })),
  ];

  const overallCefr = computeOverallCefr(profileCefrBySkill);

  const snapshot: AssistantSnapshotSummary = {
    overallCefr,
    estimatedIeltsBand: weaknessData.bandEstimator.overallBand,
    targetIeltsBand,
    ieltsTrack,
    dueCardsCount,
    lapsedCardsCount: allCards.filter((c) => c.lapses > 0).length,
    struggleVocabCount: lapsedOrStruggleVocab.length,
    topWeakSoundsCount: speakingOverview.weakSounds.length,
    correctionsCount: speakingOverview.corrections.length,
    vocabCount: allVocab.length,
    curriculumCompletedCount,
    curriculumTotalCount,
    latestBenchmarkScore: latestBenchmark?.overallScore100 ?? null,
    benchmarkDue: dueInfo.isDue,
  };

  return {
    snapshot,
    profileCefrBySkill,
    latestBenchmark,
    topVocabMatches: scoredVocab,
    topGrammarMatches: scoredGrammar,
    lapsedOrStruggleVocab,
    recentCorrections: speakingOverview.corrections.slice(0, 5).map((c) => ({
      userSentence: c.userSentence,
      correctedSentence: c.correctedSentence,
      explanationAr: c.explanationAr,
      errorType: c.errorType,
    })),
    weakSounds: speakingOverview.weakSounds.slice(0, 4).map((w) => ({
      phonemeOrPattern: w.phonemeOrPattern,
      label: w.label,
      exampleWord: w.exampleWord,
      tipAr: w.tipAr,
      errorCount: w.errorCount,
    })),
    recentIeltsAttempts: attempts.slice(0, 5),
    weaknessInsights: weaknessData.insights,
    retrievedChunks,
  };
}

export async function getAssistantStateForUser(userId: string): Promise<{
  threadId: string;
  messages: AssistantMessageDto[];
  snapshotSummary: AssistantSnapshotSummary;
}> {
  const ragContext = await buildRagContextAndRetrieve(userId, "progress summary");

  if (!isDatabaseConfigured()) {
    const bucket = getUserIeltsBucket(userId);
    return {
      threadId: bucket.assistantThreadId,
      messages: [...bucket.assistantMessages],
      snapshotSummary: ragContext.snapshot,
    };
  }

  const db = getDb();
  const [thread] = await db
    .select()
    .from(schema.assistantThreads)
    .where(eq(schema.assistantThreads.userId, userId))
    .orderBy(desc(schema.assistantThreads.updatedAt))
    .limit(1);

  if (!thread) {
    const now = new Date();
    const threadId = crypto.randomUUID();
    await db.insert(schema.assistantThreads).values({
      id: threadId,
      userId,
      title: "Personal RAG AI Coach",
      contextType: "rag_coach",
      createdAt: now,
      updatedAt: now,
    });
    const welcome = {
      ...createSeededAssistantMessages()[0],
      id: `welcome-${threadId}`,
    };
    await db.insert(schema.assistantMessages).values({
      id: welcome.id,
      threadId,
      role: welcome.role,
      content: welcome.content,
      metadata: {
        citations: welcome.citations,
        suggestedVocab: welcome.suggestedVocab,
      },
      createdAt: now,
    });
    return {
      threadId,
      messages: [welcome],
      snapshotSummary: ragContext.snapshot,
    };
  }

  const msgRows = await db
    .select()
    .from(schema.assistantMessages)
    .where(eq(schema.assistantMessages.threadId, thread.id))
    .orderBy(schema.assistantMessages.createdAt);

  const messages: AssistantMessageDto[] = msgRows.map((row) => {
    const meta = (row.metadata ?? {}) as {
      suggestedVocab?: AssistantMessageDto["suggestedVocab"];
      citations?: string[];
    };
    return {
      id: row.id,
      role: row.role === "user" ? "user" : "assistant",
      content: row.content,
      suggestedVocab: meta.suggestedVocab,
      citations: meta.citations,
      createdAt: row.createdAt.toISOString(),
    };
  });

  return {
    threadId: thread.id,
    messages,
    snapshotSummary: ragContext.snapshot,
  };
}

export async function clearAssistantThreadForUser(
  userId: string,
): Promise<{ threadId: string; messages: AssistantMessageDto[] }> {
  const welcome = createSeededAssistantMessages();

  if (!isDatabaseConfigured()) {
    const bucket = getUserIeltsBucket(userId);
    bucket.assistantMessages = welcome;
    return {
      threadId: bucket.assistantThreadId,
      messages: welcome,
    };
  }

  const db = getDb();
  const [thread] = await db
    .select()
    .from(schema.assistantThreads)
    .where(eq(schema.assistantThreads.userId, userId))
    .orderBy(desc(schema.assistantThreads.updatedAt))
    .limit(1);

  if (thread) {
    await db
      .delete(schema.assistantMessages)
      .where(eq(schema.assistantMessages.threadId, thread.id));

    const now = new Date();
    const initialMsg = welcome[0];
    await db.insert(schema.assistantMessages).values({
      id: crypto.randomUUID(),
      threadId: thread.id,
      role: initialMsg.role,
      content: initialMsg.content,
      metadata: {
        citations: initialMsg.citations,
        suggestedVocab: initialMsg.suggestedVocab,
      },
      createdAt: now,
    });

    return { threadId: thread.id, messages: welcome };
  }

  const fresh = await getAssistantStateForUser(userId);
  return { threadId: fresh.threadId, messages: fresh.messages };
}

export async function appendAssistantTurnForUser(
  userId: string,
  params: {
    threadId?: string;
    userContent: string;
    assistantContent: string;
    citations?: string[];
    suggestedVocab?: AssistantMessageDto["suggestedVocab"];
  },
): Promise<{
  threadId: string;
  userMessage: AssistantMessageDto;
  assistantMessage: AssistantMessageDto;
}> {
  const now = new Date();
  const userMessage: AssistantMessageDto = {
    id: crypto.randomUUID(),
    role: "user",
    content: params.userContent,
    createdAt: now.toISOString(),
  };
  const assistantMessage: AssistantMessageDto = {
    id: crypto.randomUUID(),
    role: "assistant",
    content: params.assistantContent,
    citations: params.citations,
    suggestedVocab: params.suggestedVocab,
    createdAt: new Date(now.getTime() + 10).toISOString(),
  };

  if (!isDatabaseConfigured()) {
    const bucket = getUserIeltsBucket(userId);
    bucket.assistantMessages.push(userMessage, assistantMessage);
    return {
      threadId: bucket.assistantThreadId,
      userMessage,
      assistantMessage,
    };
  }

  const db = getDb();
  let targetThreadId = params.threadId;
  if (!targetThreadId) {
    const state = await getAssistantStateForUser(userId);
    targetThreadId = state.threadId;
  } else {
    const [ownedThread] = await db
      .select({ id: schema.assistantThreads.id })
      .from(schema.assistantThreads)
      .where(
        and(
          eq(schema.assistantThreads.id, targetThreadId),
          eq(schema.assistantThreads.userId, userId),
        ),
      )
      .limit(1);
    if (!ownedThread) {
      throw new Error("ASSISTANT_THREAD_NOT_FOUND");
    }
  }

  await db.insert(schema.assistantMessages).values([
    {
      id: userMessage.id,
      threadId: targetThreadId,
      role: "user",
      content: userMessage.content,
      metadata: null,
      createdAt: now,
    },
    {
      id: assistantMessage.id,
      threadId: targetThreadId,
      role: "assistant",
      content: assistantMessage.content,
      metadata: {
        citations: assistantMessage.citations ?? [],
        suggestedVocab: assistantMessage.suggestedVocab ?? [],
      },
      createdAt: new Date(now.getTime() + 10),
    },
  ]);

  await db
    .update(schema.assistantThreads)
    .set({ updatedAt: now })
    .where(eq(schema.assistantThreads.id, targetThreadId));

  return {
    threadId: targetThreadId,
    userMessage,
    assistantMessage,
  };
}
