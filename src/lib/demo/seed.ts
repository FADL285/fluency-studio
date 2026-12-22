import "server-only";
import { buildAiCacheKey } from "@/lib/ai/cache-key";
import type { DemoDatabase } from "@/lib/db/demo";
import * as schema from "@/lib/db/schema";
import { upsertCurriculumUnits } from "@/lib/db/curriculum-seed";
import {
  DEMO_USER_ID,
  createDemoBenchmarks,
  createDemoIeltsAttempts,
  createDemoSpeakingCorrections,
  createDemoSpeakingSessions,
  createDemoStudyData,
} from "@/lib/demo/seed-data";

const date = (iso: string) => new Date(iso);
const optionalDate = (iso: string | null | undefined) => (iso ? new Date(iso) : null);

/**
 * Fills a fresh demo database: the public curriculum, the demo user with a profile, a
 * vocabulary vault with FSRS cards at different stages and a week of reviews, IELTS and
 * EF SET history, and one speaking session with its corrections.
 */
export async function seedDemoDatabase(db: DemoDatabase): Promise<void> {
  const now = new Date();
  const { vocab, grammar, cards, profile, stats } = createDemoStudyData();

  await upsertCurriculumUnits(db);

  await db.insert(schema.users).values({
    id: DEMO_USER_ID,
    name: profile.name,
    email: profile.email,
    emailVerified: true,
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(schema.userProfile).values({
    id: `profile-${DEMO_USER_ID}`,
    userId: DEMO_USER_ID,
    cefrBySkill: profile.cefrBySkill,
    targetIeltsBand: profile.targetIeltsBand,
    dailyGoalMinutes: profile.dailyGoalMinutes,
    preferredAccent: profile.preferredAccent,
    ieltsTrack: profile.ieltsTrack,
    weaknessFocusAr: stats.weaknessFocusAr,
  });

  await db.insert(schema.vocabItems).values(
    vocab.map(({ createdAt, updatedAt, ...item }) => ({
      ...item,
      createdAt: date(createdAt),
      updatedAt: date(updatedAt),
    })),
  );

  await db.insert(schema.grammarNotes).values(
    grammar.map(({ createdAt, ...note }) => ({ ...note, createdAt: date(createdAt) })),
  );

  await db.insert(schema.fsrsCards).values(
    cards.map(({ due, lastReview, ...card }) => ({
      ...card,
      due: date(due),
      lastReview: optionalDate(lastReview),
    })),
  );

  // Six days of short sessions, so the streak, goal ring and progress charts have history.
  const reviewed = cards.filter((card) => card.state !== 0).slice(0, 3);
  await db.insert(schema.reviewLogs).values(
    [1, 2, 3, 4, 5, 6].flatMap((daysAgo) =>
      reviewed.map((card, index) => ({
        id: `demo-log-${daysAgo}-${index}`,
        cardId: card.id,
        userId: DEMO_USER_ID,
        rating: index === 2 && daysAgo % 3 === 0 ? 1 : 3,
        state: card.state,
        due: date(card.due),
        stability: card.stability,
        difficulty: card.difficulty,
        elapsedDays: 1,
        scheduledDays: 2,
        durationMs: 9_000 + index * 2_000,
        reviewedAt: new Date(now.getTime() - daysAgo * 86_400_000 - index * 60_000),
      })),
    ),
  );

  await db.insert(schema.benchmarkTests).values(
    createDemoBenchmarks().map((benchmark) => ({
      id: benchmark.id,
      userId: DEMO_USER_ID,
      skill: benchmark.source,
      cefrResult: benchmark.cefrLevel,
      score: benchmark.overallScore100 ?? 0,
      totalQuestions: 10,
      weakAreas: [],
      answers: {
        source: benchmark.source,
        title: benchmark.title,
        ieltsEquiv: benchmark.ieltsEquiv,
        skillScores: benchmark.skillScores,
        certificateUrl: benchmark.certificateUrl,
        notes: benchmark.notes,
        submittedAnswers: {},
      },
      completedAt: date(benchmark.testDate),
      createdAt: date(benchmark.testDate),
    })),
  );

  await db.insert(schema.ieltsAttempts).values(
    createDemoIeltsAttempts().map((attempt) => ({
      id: attempt.id,
      userId: DEMO_USER_ID,
      track: attempt.track,
      section: attempt.section,
      prompt: attempt.prompt,
      userResponse: attempt.userResponse,
      bandScore: attempt.bandScore,
      criteriaScores: attempt.criteriaScores,
      feedbackAr: attempt.feedbackAr,
      createdAt: date(attempt.createdAt),
    })),
  );
  // Model answers live beside the attempt, in the same ai_cache entry the IELTS store reads.
  const attemptsWithAnswers = createDemoIeltsAttempts().filter((attempt) => attempt.modelAnswer);
  if (attemptsWithAnswers.length > 0) {
    await db.insert(schema.aiCache).values(
      attemptsWithAnswers.map((attempt) => ({
        id: `demo-attempt-meta-${attempt.id}`,
        cacheKey: buildAiCacheKey("ielts_attempt_meta", attempt.id),
        task: "ielts_attempt_meta",
        model: "system",
        response: { modelAnswer: attempt.modelAnswer },
        hitCount: 0,
      })),
    );
  }

  await db.insert(schema.speakingSessions).values(
    createDemoSpeakingSessions().map((session) => ({
      id: session.id,
      userId: DEMO_USER_ID,
      topic: session.topic,
      mode: session.mode,
      accent: session.accent,
      transcript: session.transcript,
      durationSec: session.durationSec,
      estimatedBand: session.estimatedBand,
      cefrEstimate: session.cefrEstimate,
      feedbackAr: session.feedbackAr,
      createdAt: date(session.createdAt),
    })),
  );

  await db.insert(schema.speakingCorrections).values(
    createDemoSpeakingCorrections().map((correction) => ({
      id: correction.id,
      sessionId: correction.sessionId,
      userId: DEMO_USER_ID,
      userSentence: correction.userSentence,
      correctedSentence: correction.correctedSentence,
      errorType: correction.errorType,
      explanationAr: correction.explanationAr,
      severity: correction.severity,
      createdAt: date(correction.createdAt),
    })),
  );
}
