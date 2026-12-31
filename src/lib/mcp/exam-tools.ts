import "server-only";
import { createHash } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { after } from "next/server";
import { z } from "zod";
import { indexImportedItems } from "@/lib/capture/bulk-capture";
import { titleKey } from "@/lib/courses/dedup";
import { listCoursesForUser } from "@/lib/courses/store";
import { MAX_EXAM_QUESTIONS, examSchema, retakeAnswerSchema } from "@/lib/exams/schemas";
import { ExamConflictError, ExamNotFoundError, getExam, listExams, saveExam, saveRetake } from "@/lib/exams/store";
import { fail, ok } from "@/lib/mcp/answer";
import { MAX_CARDS_PER_SESSION } from "@/lib/speaking/assistant-session";

const HOW_TO_RETAKE = [
  "Ask the questions one at a time, as they are written, and wait for the learner's answer.",
  "Don't show their old answer, the suggested answer or the old mistakes before they answer.",
  "After each answer, tell them in Egyptian Arabic which old mistakes are gone, what to fix next, and then the suggested answer with its explanation.",
  "At the end call save_exam_retake with every answer they gave, word for word.",
];

/** Lets an assistant save an exam the learner took, and hold it again. */
export function registerExamTools(server: McpServer, userId: string): void {
  server.registerTool(
    "save_exam",
    {
      title: "Save an Exam",
      description: `Save an exam the learner took, such as the speaking exam at the end of a course level: each question, their own answer, the suggested answer with a clear explanation, the mistakes, and their strengths and weak points. It shows on their My exams page, where they can take it again and compare. Save only what really happened: never invent an answer, a mistake or a score, and tell the learner first if you don't have their exact words. Mistakes that were logged before, also with save_speaking_session, are not added twice; the ${MAX_CARDS_PER_SESSION} most serious new ones become review cards. An exam can't be changed after saving, so send all of it at once.`,
      inputSchema: examSchema.extend({
        courseTitle: z
          .string()
          .trim()
          .min(1)
          .max(200)
          .optional()
          .describe("The course it belongs to, as list_courses names it. Leave it out for an exam outside the courses."),
        mistakesSavedBefore: z
          .boolean()
          .default(false)
          .describe(
            "true when this exam's mistakes are already in the app, for example from save_speaking_session. The exam still shows them, but nothing is logged again.",
          ),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ courseTitle, mistakesSavedBefore, ...exam }) => {
      const courses = courseTitle ? await listCoursesForUser(userId) : [];
      const course = courses.find(({ title }) => titleKey(title) === titleKey(courseTitle ?? ""));
      if (courseTitle && !course) {
        const titles = courses.map(({ title }) => `"${title}"`).join(", ");
        return fail(
          `Nothing was saved: there is no course called "${courseTitle}". ${titles ? `The learner's courses: ${titles}.` : "The learner has no courses yet."} Use one of those titles, or leave courseTitle out.`,
        );
      }
      const { cardItemIds, ...saved } = await saveExam(userId, { ...exam, courseId: course?.id }, { mistakesSavedBefore });
      if (saved.alreadySaved) {
        return ok({
          status: "already_saved",
          examId: saved.id,
          note: "An exam with this title and day was saved before. Nothing was added now. For a different exam on the same day, use another title.",
        });
      }
      if (cardItemIds.length > 0) after(() => indexImportedItems(userId, { vocabIds: cardItemIds, grammarIds: [] }));
      return ok({
        status: "saved",
        examId: saved.id,
        questions: exam.questions.length,
        mistakesLogged: saved.mistakesLogged,
        cardsForReview: saved.cards,
      });
    },
  );

  server.registerTool(
    "get_exams",
    {
      title: "Get Exams",
      description:
        "List the exams the learner saved, or get one of them with its questions, answers, suggested answers, mistakes and earlier retakes. Call it when they ask about an exam or want to take one again.",
      inputSchema: z.object({
        examId: z.string().trim().min(1).max(100).optional().describe("The exam to read in full. Leave it out for the list."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ examId }) => {
      if (!examId) return ok({ exams: await listExams(userId) });
      try {
        return ok({ exam: await getExam(userId, examId), howToRetake: HOW_TO_RETAKE });
      } catch (error) {
        if (error instanceof ExamNotFoundError) return fail("Exam not found. Call get_exams without examId for the list.");
        throw error;
      }
    },
  );

  server.registerTool(
    "save_exam_retake",
    {
      title: "Save an Exam Retake",
      description:
        "Save an exam from get_exams that the learner just answered again with you. Call it once, at the end, with only the questions they really answered. It shows on the exam's page next to the first time and counts as speaking practice, so don't save it with save_speaking_session as well.",
      inputSchema: z.object({
        examId: z.string().trim().min(1).max(100),
        retakeId: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .describe("Any new name for this retake. Send the same one when you repeat the call, so it is saved once."),
        durationMinutes: z.number().min(0).max(120).describe("About how long it took."),
        answers: z.array(retakeAnswerSchema).min(1).max(MAX_EXAM_QUESTIONS),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ examId, retakeId, durationMinutes, answers }) => {
      const key = JSON.stringify([userId, examId, retakeId]);
      try {
        const saved = await saveRetake(userId, {
          id: `assistant-${createHash("sha256").update(key).digest("hex")}`,
          examId,
          durationSec: durationMinutes * 60,
          answers,
        });
        return ok({ status: saved ? "saved" : "already_saved" });
      } catch (error) {
        if (error instanceof ExamNotFoundError) return fail("Exam not found. Use get_exams to find it.");
        if (error instanceof ExamConflictError) return fail(error.message);
        throw error;
      }
    },
  );
}
