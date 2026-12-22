import "server-only";
import { desc, eq } from "drizzle-orm";
import { buildAiCacheKey, createRuntimeAiCacheStore } from "@/lib/ai/cache";
import { getDb, isDatabaseConfigured, schema } from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";
import {
  calculateIeltsOverallBand,
  isBenchmarkDue,
  mapEfSetScore,
  rankWeaknessInsights,
  roundIeltsBand,
  toStandardCefr,
  type BenchmarkDueStatus,
} from "@/lib/ielts/scoring";
import type {
  AssistantMessageDto,
  BandEstimatorDto,
  BenchmarkTestDto,
  IeltsAttemptDto,
  WeaknessInsightDto,
} from "@/lib/ielts/types";
import { getSpeakingOverviewForUser } from "@/lib/speaking/store";
import type { CefrLevel, IeltsTrack } from "@/lib/types/domain";

interface IeltsAttemptMetaCache {
  modelAnswer?: string;
  lineByLineFixes?: Array<{
    original: string;
    improved: string;
    reasonAr: string;
  }>;
}

interface UserIeltsBucket {
  benchmarks: BenchmarkTestDto[];
  attempts: IeltsAttemptDto[];
  assistantThreadId: string;
  assistantMessages: AssistantMessageDto[];
}

interface IeltsDemoStoreState {
  users: Record<string, UserIeltsBucket>;
}

const globalForIeltsStore = globalThis as typeof globalThis & {
  __fluencyStudioIeltsStore?: IeltsDemoStoreState;
};

function createSeededBenchmarks(): BenchmarkTestDto[] {
  const now = Date.now();
  const daysAgo = (days: number) =>
    new Date(now - days * 86_400_000).toISOString();

  return [
    {
      id: "seed-bench-placement",
      source: "placement",
      title: "Initial Adaptive Placement",
      testDate: daysAgo(92),
      overallScore100: 48,
      cefrLevel: "B1",
      ieltsEquiv: 5.0,
      skillScores: { reading: 52, listening: 50, writing: 44, speaking: 46 },
      certificateUrl: null,
      notes: "Initial diagnostic placement baseline.",
    },
    {
      id: "seed-bench-efset-quick",
      source: "built_in_efset_quick",
      title: "EF SET Quick Check (15m)",
      testDate: daysAgo(63),
      overallScore100: 55,
      cefrLevel: "B2",
      ieltsEquiv: 6.0,
      skillScores: { reading: 58, listening: 56, writing: 52, speaking: 54 },
      certificateUrl: null,
      notes: "Month 2 progress check — solid B2 jump after FSRS & Voice Lab.",
    },
    {
      id: "seed-bench-external-efset",
      source: "external_efset",
      title: "External EF SET Certificate",
      testDate: daysAgo(34),
      overallScore100: 62,
      cefrLevel: "C1",
      ieltsEquiv: 7.0,
      skillScores: { reading: 68, listening: 66, writing: 56, speaking: 58 },
      certificateUrl: "https://cert.efset.org/demo-ahmed-c1",
      notes: "Imported EF SET certificate — 34 days ago (monthly check due!).",
    },
  ];
}

function createSeededIeltsAttempts(): IeltsAttemptDto[] {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3_600_000).toISOString();

  return [
    {
      id: "seed-ielts-reading-1",
      track: "general",
      section: "reading",
      prompt: "The Rise of Asynchronous Engineering Culture",
      userResponse: "4/4 questions answered accurately",
      bandScore: 7.5,
      criteriaScores: { accuracy: 88, tfng: 100, summary: 75 },
      feedbackAr:
        "قراءة سريعة وممتازة! استوعبت التفاصيل الدقيقة في True/False/Not Given بوضوح.",
      createdAt: hoursAgo(96),
    },
    {
      id: "seed-ielts-listening-1",
      track: "general",
      section: "listening",
      prompt: "Section 1/2 — Coworking & Study Hub Orientation",
      userResponse: "3/3 listening items",
      bandScore: 7.0,
      criteriaScores: { accuracy: 85, distractors: 80 },
      feedbackAr:
        "أداء قوي جداً! قدرت تلقط المشتتات لما المتحدث غير السعر والوقت في نفس الجملة.",
      createdAt: hoursAgo(72),
    },
    {
      id: "seed-ielts-writing-t2",
      track: "general",
      section: "writing_t2",
      prompt: "Remote Work & Urban Balance (Task 2 Essay)",
      userResponse:
        "I am agree that remote work has many benefits for workers. Yesterday we discuss about how traffic wastes time, and in my opinion I think companies should allow remote days.",
      bandScore: 6.0,
      criteriaScores: {
        taskResponse: 6.5,
        coherenceCohesion: 6.5,
        lexicalResource: 6.0,
        grammaticalRangeAccuracy: 5.5,
      },
      feedbackAr:
        "أفكارك منطقية وواضحة، بس فيه كام غلطة متكررة زي I am agree و discuss about نزلت تقييم الـ Grammar لـ 5.5. ظبط دول وهتطلع لـ 7.0+ فوراً.",
      modelAnswer:
        "While remote work introduces minor coordination challenges, I am convinced that its benefits for deep focus and urban sustainability far outweigh any drawbacks...",
      createdAt: hoursAgo(48),
    },
    {
      id: "seed-ielts-speaking-1",
      track: "general",
      section: "speaking",
      prompt: "Part 1 — Work, Tech & Daily Routine",
      userResponse:
        "I work as a software engineer and I very like solving backend issues with my team, even when deadlines are tight.",
      bandScore: 6.5,
      criteriaScores: {
        fluencyCoherence: 7.0,
        lexicalResource: 6.5,
        grammaticalRangeAccuracy: 6.0,
        pronunciation: 6.5,
      },
      feedbackAr:
        "طلاقتك حلوة جداً وواثق! خد بالك بس من I very like (الأصح I really enjoy) ووسّع إجابتك بمثال سريع.",
      modelAnswer:
        "I work as a software engineer, and what I genuinely enjoy most is diagnosing tricky performance bottlenecks with my team before shipping clean solutions.",
      createdAt: hoursAgo(24),
    },
  ];
}

/** Seed thread for Local Demo Mode. Also used by assistant.ts. */
export function createSeededAssistantMessages(): AssistantMessageDto[] {
  const now = new Date(Date.now() - 2 * 3_600_000).toISOString();
  return [
    {
      id: "seed-assistant-welcome",
      role: "assistant",
      content:
        "أهلاً يا بطل! أنا الكوتش الشخصي بتاعك في Fluency Studio. شايف من بياناتك إن مستواك العام B2 وسكور الـ IELTS التقديري 7.0 (وهدفك 8.0)، بس آخر امتحان EF SET كان من 34 يوم وكمان عندنا كام كلمة زي figure out و bottleneck محتاجين تلميع. اسألني أي سؤال عن غلطاتك أو خطتك للـ Band 8!",
      citations: [
        "Profile: B2 · IELTS 7.0 → 8.0",
        "Benchmark: EF SET C1 (34d ago · due)",
        "Vocab Struggle: figure out (2x), bottleneck (1x)",
      ],
      suggestedVocab: [
        {
          term: "bottleneck",
          meaningAr: "عنق الزجاجة / النقطة اللي معطلة الشغل",
          exampleEn: "Indexing that table removed our main performance bottleneck.",
        },
        {
          term: "barring",
          meaningAr: "ما لم يحدث / باستثناء لو حصل مانع",
          exampleEn: "Barring any last-minute bugs, we'll ship on Thursday.",
        },
      ],
      createdAt: now,
    },
  ];
}

function getIeltsStoreState(): IeltsDemoStoreState {
  if (!globalForIeltsStore.__fluencyStudioIeltsStore) {
    globalForIeltsStore.__fluencyStudioIeltsStore = { users: {} };
  }
  return globalForIeltsStore.__fluencyStudioIeltsStore;
}

/** Demo-mode bucket for one user. Also used by assistant.ts. */
export function getUserIeltsBucket(userId: string): UserIeltsBucket {
  const store = getIeltsStoreState();
  if (!store.users[userId]) {
    store.users[userId] = {
      benchmarks: createSeededBenchmarks(),
      attempts: createSeededIeltsAttempts(),
      assistantThreadId: `demo-thread-${userId}`,
      assistantMessages: createSeededAssistantMessages(),
    };
  }
  return store.users[userId];
}

// ============================================================================
// Metadata Caches for Neon Mode
// ============================================================================

async function getAttemptMeta(attemptId: string): Promise<IeltsAttemptMetaCache | null> {
  const cache = createRuntimeAiCacheStore("ielts_attempt_meta");
  const key = buildAiCacheKey("ielts_attempt_meta", attemptId);
  const raw = await cache.get(key);
  if (!raw || typeof raw !== "object") return null;
  return raw as IeltsAttemptMetaCache;
}

async function setAttemptMeta(
  attemptId: string,
  meta: IeltsAttemptMetaCache,
): Promise<void> {
  const cache = createRuntimeAiCacheStore("ielts_attempt_meta");
  const key = buildAiCacheKey("ielts_attempt_meta", attemptId);
  await cache.set(key, meta, { task: "ielts_attempt_meta", model: "system" });
}

// ============================================================================
// Benchmarks Repository
// ============================================================================

function mapBenchmarkRowToDto(
  row: typeof schema.benchmarkTests.$inferSelect,
): BenchmarkTestDto {
  const answersObj = (row.answers ?? {}) as Record<string, unknown>;
  const sourceRaw = answersObj.source;
  const source: BenchmarkTestDto["source"] =
    sourceRaw === "built_in_efset_quick" ||
    sourceRaw === "built_in_efset_full" ||
    sourceRaw === "external_efset" ||
    sourceRaw === "ielts_official" ||
    sourceRaw === "placement" ||
    sourceRaw === "other"
      ? sourceRaw
      : row.skill === "placement"
        ? "placement"
        : "built_in_efset_quick";

  const mapping = mapEfSetScore(row.score);
  const ieltsEquiv =
    typeof answersObj.ieltsEquiv === "number"
      ? answersObj.ieltsEquiv
      : mapping.ieltsBandEquiv;
  const skillScores =
    answersObj.skillScores && typeof answersObj.skillScores === "object"
      ? (answersObj.skillScores as Record<string, number>)
      : { overall: row.score };

  return {
    id: row.id,
    source,
    title:
      typeof answersObj.title === "string" && answersObj.title.trim()
        ? answersObj.title
        : `Benchmark (${row.skill})`,
    testDate: row.completedAt.toISOString(),
    overallScore100: row.score,
    cefrLevel: row.cefrResult,
    ieltsEquiv,
    skillScores,
    certificateUrl:
      typeof answersObj.certificateUrl === "string"
        ? answersObj.certificateUrl
        : null,
    notes: typeof answersObj.notes === "string" ? answersObj.notes : null,
  };
}

export async function getBenchmarksForUser(userId: string): Promise<{
  benchmarks: BenchmarkTestDto[];
  dueInfo: BenchmarkDueStatus;
}> {
  let benchmarks: BenchmarkTestDto[];

  if (!isDatabaseConfigured()) {
    const bucket = getUserIeltsBucket(userId);
    benchmarks = [...bucket.benchmarks].sort(
      (a, b) => new Date(a.testDate).getTime() - new Date(b.testDate).getTime(),
    );
  } else {
    const db = getDb();
    const rows = await db
      .select()
      .from(schema.benchmarkTests)
      .where(eq(schema.benchmarkTests.userId, userId))
      .orderBy(desc(schema.benchmarkTests.completedAt));

    benchmarks = rows
      .map(mapBenchmarkRowToDto)
      .sort(
        (a, b) => new Date(a.testDate).getTime() - new Date(b.testDate).getTime(),
      );
  }

  const latest = benchmarks[benchmarks.length - 1] ?? null;
  const dueInfo = isBenchmarkDue(latest ? latest.testDate : null);

  return { benchmarks, dueInfo };
}

export async function saveBenchmarkForUser(
  userId: string,
  input: {
    source: BenchmarkTestDto["source"];
    title: string;
    testDate?: string;
    overallScore100: number | null;
    cefrLevel: CefrLevel;
    ieltsEquiv: number;
    skillScores: Record<string, number>;
    totalQuestions?: number;
    weakAreas?: string[];
    submittedAnswers?: Record<string, unknown>;
    certificateUrl?: string | null;
    notes?: string | null;
  },
): Promise<{
  benchmark: BenchmarkTestDto;
  dueInfo: BenchmarkDueStatus;
}> {
  const now = new Date();
  const testDateObj = input.testDate ? new Date(input.testDate) : now;
  const validDate = Number.isNaN(testDateObj.getTime()) ? now : testDateObj;
  const score100 =
    input.overallScore100 !== null
      ? Math.round(Math.min(100, Math.max(0, input.overallScore100)))
      : Math.round(Math.min(100, Math.max(20, input.ieltsEquiv * 10)));

  const benchmark: BenchmarkTestDto = {
    id: crypto.randomUUID(),
    source: input.source,
    title: input.title,
    testDate: validDate.toISOString(),
    overallScore100: score100,
    cefrLevel: input.cefrLevel,
    ieltsEquiv: roundIeltsBand(input.ieltsEquiv),
    skillScores: input.skillScores,
    certificateUrl: input.certificateUrl ?? null,
    notes: input.notes ?? null,
  };

  if (!isDatabaseConfigured()) {
    const bucket = getUserIeltsBucket(userId);
    bucket.benchmarks.push(benchmark);

    // Sync profile skill estimates when placement or full exam completes
    const demoStore = getDemoStore();
    if (input.source === "placement" || input.source === "built_in_efset_full") {
      const nextSkills = { ...demoStore.profile.cefrBySkill };
      for (const skill of ["reading", "listening", "writing", "speaking"] as const) {
        if (typeof input.skillScores[skill] === "number") {
          nextSkills[skill] = toStandardCefr(
            mapEfSetScore(input.skillScores[skill]).cefrLevel,
          );
        }
      }
      demoStore.profile.cefrBySkill = nextSkills;
    }
    demoStore.stats.estimatedIeltsBand = roundIeltsBand(
      (demoStore.stats.estimatedIeltsBand + benchmark.ieltsEquiv) / 2,
    );
  } else {
    const db = getDb();
    await db.insert(schema.benchmarkTests).values({
      id: benchmark.id,
      userId,
      skill: input.source,
      cefrResult: benchmark.cefrLevel,
      score: score100,
      totalQuestions: input.totalQuestions ?? 10,
      weakAreas: input.weakAreas ?? [],
      answers: {
        source: benchmark.source,
        title: benchmark.title,
        ieltsEquiv: benchmark.ieltsEquiv,
        skillScores: benchmark.skillScores,
        certificateUrl: benchmark.certificateUrl,
        notes: benchmark.notes,
        submittedAnswers: input.submittedAnswers ?? {},
      },
      completedAt: validDate,
      createdAt: now,
    });

    if (input.source === "placement" || input.source === "built_in_efset_full") {
      const [profile] = await db
        .select()
        .from(schema.userProfile)
        .where(eq(schema.userProfile.userId, userId))
        .limit(1);
      if (profile) {
        const nextSkills = { ...profile.cefrBySkill };
        for (const skill of ["reading", "listening", "writing", "speaking"] as const) {
          if (typeof input.skillScores[skill] === "number") {
            nextSkills[skill] = toStandardCefr(
              mapEfSetScore(input.skillScores[skill]).cefrLevel,
            );
          }
        }
        await db
          .update(schema.userProfile)
          .set({ cefrBySkill: nextSkills, updatedAt: now })
          .where(eq(schema.userProfile.userId, userId));
      }
    }
  }

  const { dueInfo } = await getBenchmarksForUser(userId);
  return { benchmark, dueInfo };
}

// ============================================================================
// IELTS Attempts & Band Estimator
// ============================================================================

export async function getIeltsAttemptsForUser(
  userId: string,
): Promise<IeltsAttemptDto[]> {
  if (!isDatabaseConfigured()) {
    const bucket = getUserIeltsBucket(userId);
    return [...bucket.attempts].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  const db = getDb();
  const rows = await db
    .select()
    .from(schema.ieltsAttempts)
    .where(eq(schema.ieltsAttempts.userId, userId))
    .orderBy(desc(schema.ieltsAttempts.createdAt))
    .limit(40);

  return Promise.all(
    rows.map(async (row) => {
      const meta = await getAttemptMeta(row.id);
      const section: IeltsAttemptDto["section"] =
        row.section === "writing_t1" ||
        row.section === "writing_t2" ||
        row.section === "speaking" ||
        row.section === "reading" ||
        row.section === "listening"
          ? row.section
          : "writing_t2";

      return {
        id: row.id,
        track: row.track,
        section,
        prompt: row.prompt,
        userResponse: row.userResponse,
        bandScore: row.bandScore,
        criteriaScores: row.criteriaScores ?? {},
        feedbackAr: row.feedbackAr,
        modelAnswer: meta?.modelAnswer,
        createdAt: row.createdAt.toISOString(),
      };
    }),
  );
}

export async function saveIeltsAttemptForUser(
  userId: string,
  input: {
    track: IeltsTrack;
    section: IeltsAttemptDto["section"];
    prompt: string;
    userResponse: string;
    bandScore: number;
    criteriaScores: Record<string, number>;
    feedbackAr: string;
    modelAnswer?: string;
    lineByLineFixes?: IeltsAttemptMetaCache["lineByLineFixes"];
  },
): Promise<IeltsAttemptDto> {
  const now = new Date();
  const attempt: IeltsAttemptDto = {
    id: crypto.randomUUID(),
    track: input.track,
    section: input.section,
    prompt: input.prompt,
    userResponse: input.userResponse,
    bandScore: roundIeltsBand(input.bandScore),
    criteriaScores: input.criteriaScores,
    feedbackAr: input.feedbackAr,
    modelAnswer: input.modelAnswer,
    createdAt: now.toISOString(),
  };

  if (!isDatabaseConfigured()) {
    const bucket = getUserIeltsBucket(userId);
    bucket.attempts.unshift(attempt);
    return attempt;
  }

  const db = getDb();
  await db.insert(schema.ieltsAttempts).values({
    id: attempt.id,
    userId,
    track: attempt.track,
    section: attempt.section,
    prompt: attempt.prompt,
    userResponse: attempt.userResponse,
    bandScore: attempt.bandScore,
    criteriaScores: attempt.criteriaScores,
    feedbackAr: attempt.feedbackAr,
    createdAt: now,
  });

  if (input.modelAnswer || input.lineByLineFixes) {
    await setAttemptMeta(attempt.id, {
      modelAnswer: input.modelAnswer,
      lineByLineFixes: input.lineByLineFixes,
    });
  }

  return attempt;
}

function computeBandEstimator(params: {
  attempts: IeltsAttemptDto[];
  benchmarks: BenchmarkTestDto[];
  targetBand: number;
}): BandEstimatorDto {
  const latestBenchmarkBand =
    params.benchmarks[params.benchmarks.length - 1]?.ieltsEquiv ?? 6.5;

  const avgSkill = (
    sections: IeltsAttemptDto["section"][],
    fallback: number,
  ): number => {
    const matching = params.attempts.filter((a) => sections.includes(a.section));
    if (matching.length === 0) return roundIeltsBand(fallback);
    const slice = matching.slice(0, 5);
    return roundIeltsBand(
      slice.reduce((sum, item) => sum + item.bandScore, 0) / slice.length,
    );
  };

  const reading = avgSkill(["reading"], Math.min(8.5, latestBenchmarkBand + 0.5));
  const listening = avgSkill(["listening"], latestBenchmarkBand);
  const writing = avgSkill(["writing_t1", "writing_t2"], Math.max(5.5, latestBenchmarkBand - 0.5));
  const speaking = avgSkill(["speaking"], Math.max(5.5, latestBenchmarkBand - 0.5));

  const overallBand = calculateIeltsOverallBand({
    reading,
    listening,
    writing,
    speaking,
  });

  const writingOrSpeaking = params.attempts.filter(
    (a) =>
      a.section === "writing_t1" ||
      a.section === "writing_t2" ||
      a.section === "speaking",
  );

  const avgCriterion = (keys: string[], fallback: number): number => {
    const vals: number[] = [];
    for (const attempt of writingOrSpeaking) {
      for (const k of keys) {
        const v = attempt.criteriaScores[k];
        if (typeof v === "number" && Number.isFinite(v)) {
          vals.push(v);
        }
      }
    }
    if (vals.length === 0) return roundIeltsBand(fallback);
    return roundIeltsBand(vals.reduce((s, v) => s + v, 0) / vals.length);
  };

  const criteriaAverages = {
    taskResponse: avgCriterion(["taskResponse", "fluencyCoherence"], writing),
    coherenceCohesion: avgCriterion(["coherenceCohesion", "fluencyCoherence"], writing),
    lexicalResource: avgCriterion(["lexicalResource"], overallBand),
    grammaticalRangeAccuracy: avgCriterion(["grammaticalRangeAccuracy"], Math.max(5.5, writing)),
  };

  return {
    overallBand,
    targetBand: params.targetBand,
    gapToTarget: Math.max(0, Math.round((params.targetBand - overallBand) * 10) / 10),
    bySkill: { reading, listening, writing, speaking },
    criteriaAverages,
  };
}

// ============================================================================
// Weakness-First Coaching Loop
// ============================================================================

export async function getWeaknessInsightsForUser(userId: string): Promise<{
  insights: WeaknessInsightDto[];
  /** Only insights backed by the learner's own activity (no generic fallbacks). */
  personalInsights: WeaknessInsightDto[];
  /** True once an IELTS attempt or benchmark exists, so the band is not a guess. */
  hasBandEvidence: boolean;
  bandEstimator: BandEstimatorDto;
  topFocusAr: string;
}> {
  const [{ benchmarks }, attempts, speakingOverview] = await Promise.all([
    getBenchmarksForUser(userId),
    getIeltsAttemptsForUser(userId),
    getSpeakingOverviewForUser(userId),
  ]);

  let targetBand = 8.0;
  let struggleVocabCount = 0;
  let lapsedCardCount = 0;
  let struggleVocabTerms: string[] = [];

  if (!isDatabaseConfigured()) {
    const demoStore = getDemoStore();
    targetBand = demoStore.profile.targetIeltsBand;
    const struggled = demoStore.vocab.filter((v) => v.lookupStruggleCount > 0);
    struggleVocabCount = struggled.reduce(
      (sum, v) => sum + v.lookupStruggleCount,
      0,
    );
    struggleVocabTerms = struggled.map(
      (v) => `${v.term} (looked up ${v.lookupStruggleCount}x)`,
    );
    lapsedCardCount = demoStore.cards.filter(
      (c) => c.lapses > 0 || new Date(c.due).getTime() <= Date.now(),
    ).length;
  } else {
    const db = getDb();
    const [profileRows, vocabRows, cardRows] = await Promise.all([
      db
        .select()
        .from(schema.userProfile)
        .where(eq(schema.userProfile.userId, userId))
        .limit(1),
      db
        .select()
        .from(schema.vocabItems)
        .where(eq(schema.vocabItems.userId, userId)),
      db
        .select()
        .from(schema.fsrsCards)
        .where(eq(schema.fsrsCards.userId, userId)),
    ]);

    targetBand = profileRows[0]?.targetIeltsBand ?? 8.0;
    const struggled = vocabRows.filter((v) => v.lookupStruggleCount > 0);
    struggleVocabCount = struggled.reduce(
      (sum, v) => sum + v.lookupStruggleCount,
      0,
    );
    struggleVocabTerms = struggled.map(
      (v) => `${v.term} (looked up ${v.lookupStruggleCount}x)`,
    );
    lapsedCardCount = cardRows.filter(
      (c) => c.lapses > 0 || c.due.getTime() <= Date.now(),
    ).length;
  }

  const bandEstimator = computeBandEstimator({
    attempts,
    benchmarks,
    targetBand,
  });

  const criterionEntries = Object.entries(bandEstimator.criteriaAverages).sort(
    (a, b) => a[1] - b[1],
  );
  const lowestCriterion = criterionEntries[0]?.[0] ?? "grammaticalRangeAccuracy";
  const lowestBand = criterionEntries[0]?.[1] ?? 6.0;

  const insights = rankWeaknessInsights({
    struggleVocabCount,
    lapsedCardCount,
    topWeakSoundErrors: speakingOverview.weakSounds.map((ws) => ({
      phonemeOrPattern: ws.phonemeOrPattern,
      label: ws.label,
      errorCount: ws.errorCount,
      exampleWord: ws.exampleWord,
    })),
    lowestIeltsCriterion: lowestCriterion,
    lowestIeltsBand: lowestBand,
    targetIeltsBand: targetBand,
    grammarErrorCount: speakingOverview.corrections.filter(
      (c) => c.errorType === "grammar",
    ).length,
    recentMistakeExamples: speakingOverview.corrections
      .slice(0, 3)
      .map((c) => `${c.userSentence} → ${c.correctedSentence}`),
    struggleVocabTerms,
  });

  if (isDatabaseConfigured()) {
    try {
      const db = getDb();
      const now = new Date();
      await db
        .delete(schema.weaknessInsights)
        .where(eq(schema.weaknessInsights.userId, userId));
      if (insights.length > 0) {
        await db.insert(schema.weaknessInsights).values(
          insights.map((ins) => ({
            id: `${userId}-${ins.id}`,
            userId,
            category: ins.category,
            title: ins.title,
            summaryAr: ins.summaryAr,
            frequencyCount: Math.max(1, ins.exampleMistakes.length),
            priorityScore: ins.priorityScore,
            exampleMistakes: ins.exampleMistakes,
            recommendedAction: ins.recommendedAction,
            createdAt: now,
            updatedAt: now,
          })),
        );
      }
    } catch {
      // Keep insights non-blocking if DB write is unavailable
    }
  }

  const topFocusAr =
    insights[0]?.summaryAr ??
    "ابدأ بمراجعة الكلمات المستحقة النهاردة وركّز على ربط الجمل بـ connectors طبيعية.";

  const hasBandEvidence = attempts.length > 0 || benchmarks.length > 0;
  const evidenceByCategory: Record<string, boolean> = {
    pronunciation: speakingOverview.weakSounds.some((ws) => ws.errorCount > 0),
    vocab: struggleVocabCount > 0 || lapsedCardCount > 0,
    ielts: hasBandEvidence,
    grammar: speakingOverview.corrections.some((c) => c.errorType === "grammar"),
  };
  const personalInsights = insights.filter(
    (insight) => evidenceByCategory[insight.category] === true,
  );

  return { insights, personalInsights, hasBandEvidence, bandEstimator, topFocusAr };
}

