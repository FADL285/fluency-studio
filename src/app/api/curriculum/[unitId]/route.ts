import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser } from "@/lib/auth/session";
import {
  getCurriculumUnitForUser,
  updateCurriculumProgressForUser,
} from "@/lib/curriculum/store";

const updateProgressSchema = z.object({
  status: z.enum(["not_started", "in_progress", "completed"]).optional(),
  quizScore: z.number().min(0).max(100).nullable().optional(),
  percentComplete: z.number().int().min(0).max(100).optional(),
  answers: z.record(z.string(), z.number().int().min(0)).optional(),
});

/**
 * GET /api/curriculum/[unitId]
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ unitId: string }> },
) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { unitId } = await context.params;
  const unit = await getCurriculumUnitForUser({ userId: user.id, unitId });

  if (!unit) {
    return NextResponse.json(
      { error: "Curriculum unit not found." },
      { status: 404 },
    );
  }

  return NextResponse.json({ unit }, { status: 200 });
}

/**
 * POST /api/curriculum/[unitId]
 * Submits mastery quiz score / answers or marks a curriculum unit as completed or in_progress.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ unitId: string }> },
) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { unitId } = await context.params;
  const existingUnit = await getCurriculumUnitForUser({
    userId: user.id,
    unitId,
  });

  if (!existingUnit) {
    return NextResponse.json(
      { error: "Curriculum unit not found." },
      { status: 404 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 },
    );
  }

  const parsed = updateProgressSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid curriculum progress payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const hasQuiz = existingUnit.quiz.length > 0;
  let computedScore: number | null = parsed.data.quizScore ?? null;
  let resolvedStatus = parsed.data.status;

  if (hasQuiz) {
    if (parsed.data.answers) {
      const answeredCount = existingUnit.quiz.filter(
        (question) => typeof parsed.data.answers?.[question.id] === "number",
      ).length;
      if (answeredCount < existingUnit.quiz.length) {
        return NextResponse.json(
          {
            error: `Answer all ${existingUnit.quiz.length} mastery quiz questions before submitting.`,
          },
          { status: 400 },
        );
      }

      const correctCount = existingUnit.quiz.reduce((count, question) => {
        const selected = parsed.data.answers?.[question.id];
        return selected === question.correctIndex ? count + 1 : count;
      }, 0);
      computedScore = Math.round((correctCount / existingUnit.quiz.length) * 100);
      resolvedStatus = computedScore >= 60 ? "completed" : "in_progress";
      // Practicing a finished unit again never takes it back.
      if (resolvedStatus !== "completed" && existingUnit.status === "completed") {
        return NextResponse.json({
          unit: existingUnit,
          messageAr: `جبت ${computedScore}% المرة دي. الوحدة لسه محسوبة خلصانة، راجع الشرح وجرّب تاني.`,
        });
      }
    } else if (parsed.data.status === "completed") {
      return NextResponse.json(
        {
          error:
            "Complete the End-of-Unit Mastery Quiz (60%+ required) before marking this unit completed.",
        },
        { status: 400 },
      );
    } else {
      computedScore = null;
      resolvedStatus =
        parsed.data.status === "not_started" ? "not_started" : "in_progress";
    }
  }

  const updated = await updateCurriculumProgressForUser({
    userId: user.id,
    unitId: existingUnit.id,
    status: resolvedStatus,
    quizScore: computedScore,
    percentComplete: parsed.data.percentComplete,
  });

  if (!updated) {
    return NextResponse.json(
      { error: "Curriculum unit not found." },
      { status: 404 },
    );
  }

  const messageAr =
    updated.status === "completed"
      ? "عاش يا بطل! خلّصت الوحدة بنجاح واتسجلت في تقدمك."
      : "تم حفظ تقدمك في الوحدة — تقدر تكمل الاختبار أو تراجع الشرح في أي وقت.";

  return NextResponse.json(
    {
      unit: updated,
      messageAr,
    },
    { status: 200 },
  );
}
