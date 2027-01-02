import "server-only";
import { and, cosineDistance, desc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { cosineSimilarity, generateEmbedding768 } from "@/lib/ai/embeddings";
import { listCurriculumUnitsForUser } from "@/lib/curriculum/store";
import {
  getDb,
  rowToFsrsCardDto,
  rowToGrammarDto,
  rowToVocabDto,
  schema,
} from "@/lib/db";
import { findStrugglingWords } from "@/lib/fsrs/struggling-words";
import type {
  AssistantSnapshotSummary,
  BenchmarkTestDto,
  IeltsAttemptDto,
  WeaknessInsightDto,
} from "@/lib/ielts/types";
import {
  getBenchmarksForUser,
  getIeltsAttemptsForUser,
  getWeaknessInsightsForUser,
} from "@/lib/ielts/store";
import { DEFAULT_CEFR_BY_SKILL, knownLevel } from "@/lib/levels";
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
  strugglingWords: (VocabItemDto & { lapses: number })[];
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
// What the tutor knows about the learner & pgvector Retrieval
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

/** The learner waits for the reply, so a slow search by meaning gives way to one by words. */
const QUERY_EMBEDDING_TIMEOUT_MS = 3_000;

export async function buildRagContextAndRetrieve(
  userId: string,
  query: string,
): Promise<LearnerRagContext> {
  const db = getDb();
  // None of these needs another one's answer, so the learner waits for the slowest, not the sum.
  const [
    { benchmarks, dueInfo },
    attempts,
    speakingOverview,
    weaknessData,
    queryEmbedding,
    curriculumUnits,
    profileRows,
    vocabRows,
    grammarRows,
    cardRows,
  ] = await Promise.all([
    getBenchmarksForUser(userId),
    getIeltsAttemptsForUser(userId),
    getSpeakingOverviewForUser(userId),
    getWeaknessInsightsForUser(userId),
    generateEmbedding768(query, QUERY_EMBEDDING_TIMEOUT_MS),
    // The units Learn serves, which the curriculum_units rows can lag behind.
    listCurriculumUnitsForUser({ userId }).then(
      ({ units }) => units,
      () => null,
    ),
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

  let profileCefrBySkill: Record<string, CefrLevel> = DEFAULT_CEFR_BY_SKILL;
  let targetIeltsBand = 8.0;
  let ieltsTrack: IeltsTrack = "general";
  let allVocab: VocabItemDto[] = [];
  let allGrammar: GrammarNoteDto[] = [];
  let allCards: FsrsCardDto[] = [];
  let curriculumCompletedCount = 0;
  let curriculumTotalCount = 12;

  const pgvectorVocabMatches: Array<VocabItemDto & { similarityScore: number }> = [];
  const pgvectorGrammarMatches: Array<GrammarNoteDto & { similarityScore: number }> = [];

  if (profileRows[0]) {
    profileCefrBySkill = profileRows[0].cefrBySkill;
    targetIeltsBand = profileRows[0].targetIeltsBand;
    ieltsTrack = profileRows[0].ieltsTrack;
  }

  allVocab = vocabRows.map(rowToVocabDto);
  allGrammar = grammarRows.map(rowToGrammarDto);
  allCards = cardRows.map(rowToFsrsCardDto);

  if (curriculumUnits) {
    curriculumTotalCount = curriculumUnits.length;
    curriculumCompletedCount = curriculumUnits.filter((unit) => unit.status === "completed").length;
  }

  if (queryEmbedding) {
    try {
      const vocabSimilarity = sql<number>`1 - (${cosineDistance(schema.vocabItems.embedding, queryEmbedding)})`;
      const grammarSimilarity = sql<number>`1 - (${cosineDistance(schema.grammarNotes.embedding, queryEmbedding)})`;
      const [vectorVocabRows, vectorGrammarRows] = await Promise.all([
        db
          .select({ item: schema.vocabItems, similarity: vocabSimilarity })
          .from(schema.vocabItems)
          .where(and(eq(schema.vocabItems.userId, userId), isNotNull(schema.vocabItems.embedding)))
          .orderBy((t) => desc(t.similarity))
          .limit(5),
        db
          .select({ note: schema.grammarNotes, similarity: grammarSimilarity })
          .from(schema.grammarNotes)
          .where(
            and(
              or(eq(schema.grammarNotes.userId, userId), isNull(schema.grammarNotes.userId)),
              isNotNull(schema.grammarNotes.embedding),
            ),
          )
          .orderBy((t) => desc(t.similarity))
          .limit(3),
      ]);

      for (const row of vectorVocabRows) {
        pgvectorVocabMatches.push({
          ...rowToVocabDto(row.item),
          similarityScore: Number(row.similarity) || 0,
        });
      }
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
  const strugglingWords = findStrugglingWords(allVocab, allCards);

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

  const overallCefr = knownLevel(profileCefrBySkill);

  const snapshot: AssistantSnapshotSummary = {
    overallCefr,
    hasBandEvidence: weaknessData.hasBandEvidence,
    estimatedIeltsBand: weaknessData.bandEstimator.overallBand,
    targetIeltsBand,
    ieltsTrack,
    dueCardsCount,
    lapsedCardsCount: allCards.filter((c) => c.lapses > 0).length,
    struggleVocabCount: strugglingWords.length,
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
    strugglingWords,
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
    weaknessInsights: weaknessData.personalInsights,
    retrievedChunks,
  };
}
