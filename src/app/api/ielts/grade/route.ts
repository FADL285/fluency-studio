import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildAiCacheKey,
  createRuntimeAiCacheStore,
  executeWithCacheAndFallback,
} from "@/lib/ai/cache";
import {
  FALLBACK_GEMINI_MODEL,
  getGeminiClient,
  isGeminiConfigured,
  PRIMARY_GEMINI_MODEL,
} from "@/lib/ai/client";
import { generateForTask } from "@/lib/ai/generate";
import { buildEgyptianArabicSystemPrompt } from "@/lib/ai/prompts";
import { resolveRequestUser } from "@/lib/auth/session";
import {
  calculateIeltsOverallBand,
  gradeIeltsSpeakingDeterministic,
  gradeIeltsWritingDeterministic,
  roundIeltsBand,
} from "@/lib/ielts/scoring";
import { getWeaknessInsightsForUser, saveIeltsAttemptForUser } from "@/lib/ielts/store";
import { IELTS_LISTENING_DRILLS, IELTS_READING_DRILLS } from "@/lib/ielts/content";
import type { IeltsWritingGradingResult } from "@/lib/ielts/types";

export const runtime = "nodejs";

const writingFields = {
  track: z.enum(["general", "academic"]).default("general"),
  prompt: z.string().trim().min(5),
  response: z.string().trim().min(10, "Write at least 10 characters to grade."),
};

const drillFields = {
  track: z.enum(["general", "academic"]).default("general"),
  drillId: z.string().trim().min(1),
  answers: z.record(z.string(), z.string()),
};

const gradeRequestSchema = z.discriminatedUnion("section", [
  z.object({ section: z.literal("writing_t1"), ...writingFields }),
  z.object({ section: z.literal("writing_t2"), ...writingFields }),
  z.object({
    section: z.literal("speaking"),
    track: z.enum(["general", "academic"]).default("general"),
    prompt: z.string().trim().min(5),
    response: z.string().trim().min(5, "Speak or enter your response to grade."),
    part: z.enum(["part1", "part2", "part3"]).optional().default("part2"),
  }),
  z.object({ section: z.literal("reading"), ...drillFields }),
  z.object({ section: z.literal("listening"), ...drillFields }),
]);

const geminiWritingSchema = z.object({
  criteria: z.object({
    taskResponse: z.number().min(0).max(9),
    coherenceCohesion: z.number().min(0).max(9),
    lexicalResource: z.number().min(0).max(9),
    grammaticalRangeAccuracy: z.number().min(0).max(9),
  }),
  feedbackAr: z.string().trim().min(1),
  lineByLineFixes: z
    .array(
      z.object({
        original: z.string().trim().min(1),
        improved: z.string().trim().min(1),
        reasonAr: z.string().trim().min(1),
      }),
    )
    .default([]),
  band85Rewrite: z.string().trim().min(1),
});

const geminiSpeakingSchema = z.object({
  criteria: z.object({
    fluencyCoherence: z.number().min(0).max(9),
    lexicalResource: z.number().min(0).max(9),
    grammaticalRangeAccuracy: z.number().min(0).max(9),
    pronunciation: z.number().min(0).max(9),
  }),
  feedbackAr: z.string().trim().min(1),
  lineByLineFixes: z
    .array(
      z.object({
        original: z.string().trim().min(1),
        improved: z.string().trim().min(1),
        reasonAr: z.string().trim().min(1),
      }),
    )
    .default([]),
  band85ModelAnswer: z.string().trim().min(1),
});

async function gradeWritingWithGemini(params: {
  userId: string;
  track: "general" | "academic";
  section: "writing_t1" | "writing_t2";
  prompt: string;
  response: string;
}): Promise<IeltsWritingGradingResult> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const cacheKey = buildAiCacheKey("ielts_writing_grade", params.response, {
    track: params.track,
    section: params.section,
    prompt: params.prompt,
  });
  const cacheStore = createRuntimeAiCacheStore("ielts_writing_grade");
  const systemInstruction = buildEgyptianArabicSystemPrompt("ielts");

  const result = await executeWithCacheAndFallback({
    cacheKey,
    cacheStore,
    task: "ielts_writing_grade",
    primaryModel: PRIMARY_GEMINI_MODEL,
    fallbackModel: FALLBACK_GEMINI_MODEL,
    runModel: async (model) => {
      const response = await generateForTask(ai, params.userId, "ielts_writing_grade", {
        model,
        contents: [
          `Grade this IELTS ${params.track.toUpperCase()} ${params.section === "writing_t1" ? "Task 1" : "Task 2"} submission strictly against the 4 official IELTS criteria.`,
          `Prompt:\n${params.prompt}`,
          `Candidate response:\n${params.response}`,
          "Instructions:",
          "- Score each of the 4 criteria in 0.5 increments (0–9): taskResponse, coherenceCohesion, lexicalResource, grammaticalRangeAccuracy.",
          "- Provide feedbackAr in warm, direct Egyptian Arabic (العامية المصرية).",
          "- Provide 2–5 concrete lineByLineFixes with original, improved, and reasonAr in Egyptian Arabic.",
          "- Provide band85Rewrite: a complete Band 8.5 personalized rewrite preserving the candidate's core ideas and voice.",
        ].join("\n\n"),
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseJsonSchema: {
            type: "object",
            properties: {
              criteria: {
                type: "object",
                properties: {
                  taskResponse: { type: "number" },
                  coherenceCohesion: { type: "number" },
                  lexicalResource: { type: "number" },
                  grammaticalRangeAccuracy: { type: "number" },
                },
                required: [
                  "taskResponse",
                  "coherenceCohesion",
                  "lexicalResource",
                  "grammaticalRangeAccuracy",
                ],
              },
              feedbackAr: { type: "string" },
              lineByLineFixes: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    original: { type: "string" },
                    improved: { type: "string" },
                    reasonAr: { type: "string" },
                  },
                  required: ["original", "improved", "reasonAr"],
                },
              },
              band85Rewrite: { type: "string" },
            },
            required: [
              "criteria",
              "feedbackAr",
              "lineByLineFixes",
              "band85Rewrite",
            ],
          },
          temperature: 0.25,
        },
      });

      const cleaned = (response.text ?? "")
        .trim()
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/```$/i, "")
        .trim();

      return geminiWritingSchema.parse(JSON.parse(cleaned));
    },
  });

  const normalizedCriteria = {
    taskResponse: roundIeltsBand(result.data.criteria.taskResponse),
    coherenceCohesion: roundIeltsBand(result.data.criteria.coherenceCohesion),
    lexicalResource: roundIeltsBand(result.data.criteria.lexicalResource),
    grammaticalRangeAccuracy: roundIeltsBand(
      result.data.criteria.grammaticalRangeAccuracy,
    ),
  };

  return {
    overallBand: calculateIeltsOverallBand(normalizedCriteria),
    criteria: normalizedCriteria,
    feedbackAr: result.data.feedbackAr,
    lineByLineFixes: result.data.lineByLineFixes,
    band85Rewrite: result.data.band85Rewrite,
  };
}

async function gradeSpeakingWithGemini(params: {
  userId: string;
  part: "part1" | "part2" | "part3";
  prompt: string;
  response: string;
}) {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const cacheKey = buildAiCacheKey("ielts_speaking_grade", params.response, {
    part: params.part,
    prompt: params.prompt,
  });
  const cacheStore = createRuntimeAiCacheStore("ielts_speaking_grade");
  const systemInstruction = buildEgyptianArabicSystemPrompt("ielts");

  const result = await executeWithCacheAndFallback({
    cacheKey,
    cacheStore,
    task: "ielts_speaking_grade",
    primaryModel: PRIMARY_GEMINI_MODEL,
    fallbackModel: FALLBACK_GEMINI_MODEL,
    runModel: async (model) => {
      const response = await generateForTask(ai, params.userId, "ielts_speaking_grade", {
        model,
        contents: [
          `Evaluate this IELTS Speaking ${params.part.toUpperCase()} response against official IELTS Speaking criteria.`,
          `Examiner Prompt:\n${params.prompt}`,
          `Candidate Answer:\n${params.response}`,
          "Score fluencyCoherence, lexicalResource, grammaticalRangeAccuracy, and pronunciation in 0.5 increments. Give feedbackAr and lineByLineFixes in conversational Egyptian Arabic plus a natural Band 8.5 spoken model answer.",
        ].join("\n\n"),
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseJsonSchema: {
            type: "object",
            properties: {
              criteria: {
                type: "object",
                properties: {
                  fluencyCoherence: { type: "number" },
                  lexicalResource: { type: "number" },
                  grammaticalRangeAccuracy: { type: "number" },
                  pronunciation: { type: "number" },
                },
                required: [
                  "fluencyCoherence",
                  "lexicalResource",
                  "grammaticalRangeAccuracy",
                  "pronunciation",
                ],
              },
              feedbackAr: { type: "string" },
              lineByLineFixes: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    original: { type: "string" },
                    improved: { type: "string" },
                    reasonAr: { type: "string" },
                  },
                  required: ["original", "improved", "reasonAr"],
                },
              },
              band85ModelAnswer: { type: "string" },
            },
            required: [
              "criteria",
              "feedbackAr",
              "lineByLineFixes",
              "band85ModelAnswer",
            ],
          },
          temperature: 0.25,
        },
      });

      const cleaned = (response.text ?? "")
        .trim()
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/```$/i, "")
        .trim();

      return geminiSpeakingSchema.parse(JSON.parse(cleaned));
    },
  });

  const normalizedCriteria = {
    fluencyCoherence: roundIeltsBand(result.data.criteria.fluencyCoherence),
    lexicalResource: roundIeltsBand(result.data.criteria.lexicalResource),
    grammaticalRangeAccuracy: roundIeltsBand(
      result.data.criteria.grammaticalRangeAccuracy,
    ),
    pronunciation: roundIeltsBand(result.data.criteria.pronunciation),
  };

  return {
    overallBand: calculateIeltsOverallBand(normalizedCriteria),
    criteria: normalizedCriteria,
    feedbackAr: result.data.feedbackAr,
    lineByLineFixes: result.data.lineByLineFixes,
    band85ModelAnswer: result.data.band85ModelAnswer,
  };
}

/**
 * POST /api/ielts/grade
 * Grades IELTS Writing Task 1/2, IELTS Speaking Parts 1-3, or Reading/Listening drills.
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

  const parsed = gradeRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid IELTS grading payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const data = parsed.data;

  // 1. Writing Task 1 or Task 2
  if (data.section === "writing_t1" || data.section === "writing_t2") {
    let grading: IeltsWritingGradingResult;
    if (isGeminiConfigured()) {
      try {
        grading = await gradeWritingWithGemini({ ...data, userId: user.id });
      } catch {
        grading = gradeIeltsWritingDeterministic(data);
      }
    } else {
      grading = gradeIeltsWritingDeterministic(data);
    }

    const attempt = await saveIeltsAttemptForUser(user.id, {
      track: data.track,
      section: data.section,
      prompt: data.prompt,
      userResponse: data.response,
      bandScore: grading.overallBand,
      criteriaScores: { ...grading.criteria },
      feedbackAr: grading.feedbackAr,
      modelAnswer: grading.band85Rewrite,
      lineByLineFixes: grading.lineByLineFixes,
    });

    const weaknessData = await getWeaknessInsightsForUser(user.id);

    return NextResponse.json(
      {
        section: data.section,
        grading,
        attempt,
        bandEstimator: weaknessData.bandEstimator,
        topGaps: weaknessData.insights.slice(0, 3),
      },
      { status: 201 },
    );
  }

  // 2. Speaking Part 1-3 Mock
  if (data.section === "speaking") {
    let grading;
    if (isGeminiConfigured()) {
      try {
        grading = await gradeSpeakingWithGemini({
          userId: user.id,
          part: data.part,
          prompt: data.prompt,
          response: data.response,
        });
      } catch {
        grading = gradeIeltsSpeakingDeterministic({
          prompt: data.prompt,
          response: data.response,
        });
      }
    } else {
      grading = gradeIeltsSpeakingDeterministic({
        prompt: data.prompt,
        response: data.response,
      });
    }

    const attempt = await saveIeltsAttemptForUser(user.id, {
      track: data.track,
      section: "speaking",
      prompt: data.prompt,
      userResponse: data.response,
      bandScore: grading.overallBand,
      criteriaScores: { ...grading.criteria },
      feedbackAr: grading.feedbackAr,
      modelAnswer: grading.band85ModelAnswer,
      lineByLineFixes: grading.lineByLineFixes,
    });

    const weaknessData = await getWeaknessInsightsForUser(user.id);

    return NextResponse.json(
      {
        section: "speaking",
        grading,
        attempt,
        bandEstimator: weaknessData.bandEstimator,
        topGaps: weaknessData.insights.slice(0, 3),
      },
      { status: 201 },
    );
  }

  // 3. Reading or Listening Drill
  const drillPool =
    data.section === "reading" ? IELTS_READING_DRILLS : IELTS_LISTENING_DRILLS;
  const drill = drillPool.find((d) => d.id === data.drillId);
  if (!drill) {
    return NextResponse.json(
      { error: "Selected Reading/Listening drill was not found." },
      { status: 404 },
    );
  }

  const results = drill.questions.map((q) => {
    const userAnswer = (data.answers[q.id] ?? "").trim();
    const isCorrect =
      userAnswer.toLowerCase() === q.correctAnswer.trim().toLowerCase();
    return {
      questionId: q.id,
      userAnswer,
      correctAnswer: q.correctAnswer,
      isCorrect,
      explanationAr: q.explanationAr,
    };
  });

  const correctCount = results.filter((r) => r.isCorrect).length;
  const total = results.length;
  const ratio = total > 0 ? correctCount / total : 0;
  const bandScore = roundIeltsBand(4.5 + ratio * 4.0);

  const feedbackAr =
    correctCount === total
      ? `ممتاز جداً! جبت ${correctCount}/${total} (${bandScore.toFixed(1)}) — لقطت التفاصيل الدقيقة والمشتتات بتركيز عالي.`
      : `جبت ${correctCount}/${total} (تقدير ${bandScore.toFixed(1)}). راجع الشرح المصري تحت لكل سؤال غلط عشان تتجنب فخاخ الـ ${data.section === "reading" ? "Not Given" : "distractors"} المرة الجاية.`;

  const attempt = await saveIeltsAttemptForUser(user.id, {
    track: data.track,
    section: data.section,
    prompt: drill.title,
    userResponse: `${correctCount}/${total} correct`,
    bandScore,
    criteriaScores: {
      accuracy: Math.round(ratio * 100),
      correctCount,
      totalQuestions: total,
    },
    feedbackAr,
  });

  const weaknessData = await getWeaknessInsightsForUser(user.id);

  return NextResponse.json(
    {
      section: data.section,
      score: correctCount,
      total,
      overallBand: bandScore,
      results,
      feedbackAr,
      attempt,
      bandEstimator: weaknessData.bandEstimator,
      topGaps: weaknessData.insights.slice(0, 3),
    },
    { status: 201 },
  );
}
