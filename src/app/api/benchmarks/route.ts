import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser } from "@/lib/auth/session";
import { scoreObjectiveBenchmark } from "@/lib/ielts/scoring";
import { BENCHMARK_QUESTION_SETS } from "@/lib/ielts/content";
import {
  getBenchmarksForUser,
  getWeaknessInsightsForUser,
  saveBenchmarkForUser,
} from "@/lib/ielts/store";

const submitBenchmarkSchema = z.object({
  mode: z.enum(["placement", "built_in_efset_quick", "built_in_efset_full"]),
  answers: z.record(z.string(), z.union([z.number(), z.string()])).default({}),
  writingSample: z.string().trim().max(4000).optional(),
  title: z.string().trim().max(120).optional(),
  durationSec: z.number().min(0).max(7200).optional(),
});

/**
 * GET /api/benchmarks
 * Returns benchmark history, 30-day due status, and built-in Placement / EF SET question sets.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { benchmarks, dueInfo } = await getBenchmarksForUser(user.id);
  const latest = benchmarks[benchmarks.length - 1] ?? null;

  return NextResponse.json(
    {
      benchmarks,
      dueInfo,
      latest,
      questionSets: BENCHMARK_QUESTION_SETS,
    },
    { status: 200 },
  );
}

/**
 * POST /api/benchmarks
 * Scores a completed Adaptive Placement or EF SET Quick (15m) / Full (50m) exam and persists it.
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

  const parsed = submitBenchmarkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid benchmark submission.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const questionSet = BENCHMARK_QUESTION_SETS.find(
    (s) => s.mode === parsed.data.mode,
  );
  if (!questionSet) {
    return NextResponse.json(
      { error: "Unknown benchmark mode." },
      { status: 400 },
    );
  }

  // An empty test measures nothing, and saving it would reset the learner's level to A1.
  const answered = questionSet.questions.some(({ id, options }) => {
    const answer = parsed.data.answers[id];
    return answer !== undefined && String(answer).trim() !== "" && options[Number(answer)] !== undefined;
  });
  if (!answered) {
    return NextResponse.json({ error: "Answer at least one question first." }, { status: 400 });
  }

  const scored = scoreObjectiveBenchmark({
    questions: questionSet.questions,
    answers: parsed.data.answers,
    writingSample: parsed.data.writingSample,
  });

  const cefrForDb =
    scored.mapping.cefrLevel === "Pre-A1" ? "A1" : scored.mapping.cefrLevel;

  const { benchmark, dueInfo } = await saveBenchmarkForUser(user.id, {
    source: parsed.data.mode,
    title: parsed.data.title?.trim() || questionSet.title,
    overallScore100: scored.overallScore100,
    cefrLevel: cefrForDb,
    ieltsEquiv: scored.mapping.ieltsBandEquiv,
    skillScores: scored.skillScores,
    totalQuestions: scored.totalQuestions,
    weakAreas: scored.weakAreas,
    submittedAnswers: {
      ...parsed.data.answers,
      ...(parsed.data.writingSample
        ? { writingSample: parsed.data.writingSample }
        : {}),
    },
    notes: `${scored.correctCount}/${scored.totalQuestions} objective items correct (${scored.mapping.description})`,
  });

  const { insights } = await getWeaknessInsightsForUser(user.id);

  return NextResponse.json(
    {
      benchmark,
      mapping: scored.mapping,
      breakdown: {
        correctCount: scored.correctCount,
        totalQuestions: scored.totalQuestions,
        weakAreas: scored.weakAreas,
        skillScores: scored.skillScores,
      },
      dueInfo,
      weaknessInsights: insights.slice(0, 3),
    },
    { status: 201 },
  );
}
