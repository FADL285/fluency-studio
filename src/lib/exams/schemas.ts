import { z } from "zod";

/** The shapes an exam arrives in: from the page, from an assistant, and from the AI that reads one. */

export const MAX_EXAM_QUESTIONS = 40;

export const examMistakeSchema = z.object({
  userSentence: z.string().trim().min(1).max(500).describe("What the learner said, word for word."),
  correctedSentence: z.string().trim().min(1).max(500).describe("The same sentence, corrected."),
  explanationAr: z.string().trim().min(1).max(1000).describe("Why, in Egyptian Arabic."),
  errorType: z.enum(["grammar", "vocab", "phrasing", "pronunciation"]).default("grammar"),
  severity: z.enum(["low", "medium", "high"]).default("medium"),
});

const examQuestionSchema = z.object({
  question: z.string().trim().min(1).max(2000).describe("The question as it was asked."),
  answer: z
    .string()
    .trim()
    .max(5000)
    .describe("The learner's answer, word for word, mistakes included. Empty when it is not known."),
  suggestedAnswer: z
    .string()
    .trim()
    .max(5000)
    .describe(
      "The better answer the examiner suggested. When none was given, write a natural one that keeps the learner's own ideas.",
    ),
  explanationAr: z
    .string()
    .trim()
    .max(3000)
    .describe(
      "In Egyptian Arabic: why the suggested answer is better, which words or grammar make the difference, and how to use them in another answer.",
    ),
  mistakes: z.array(examMistakeSchema).max(20).default([]).describe("Every real mistake in this answer."),
});

export const examSchema = z.object({
  title: z.string().trim().min(1).max(160).describe('What the exam is, such as "Level 9 speaking exam".'),
  takenOn: z.iso.date().describe("The day it was taken, as YYYY-MM-DD."),
  score: z
    .string()
    .trim()
    .max(60)
    .default("")
    .describe('The result exactly as it was given, such as "78/100" or "Pass". Empty when there was none. Never estimate one.'),
  summaryAr: z.string().trim().max(3000).default("").describe("How it went, in Egyptian Arabic."),
  strengths: z
    .array(z.string().trim().min(1).max(300))
    .max(10)
    .default([])
    .describe("What the learner did well, each in one short line of Egyptian Arabic."),
  weakPoints: z
    .array(z.string().trim().min(1).max(300))
    .max(10)
    .default([])
    .describe("What to work on, the most important first, each in one short line of Egyptian Arabic."),
  questions: z.array(examQuestionSchema).min(1).max(MAX_EXAM_QUESTIONS).describe("The questions, in order."),
});

export const oldMistakeStatusSchema = z.enum(["fixed", "repeated", "not_used"]);

export const retakeAnswerSchema = z.object({
  question: z
    .number()
    .int()
    .nonnegative()
    .describe("Which question of the exam this answers. The first one is 0."),
  answer: z.string().trim().min(1).max(5000).describe("What the learner said this time, word for word."),
  feedbackAr: z
    .string()
    .trim()
    .max(2000)
    .default("")
    .describe("What got better since the exam and what to fix next, in Egyptian Arabic."),
  oldMistakes: z
    .array(oldMistakeStatusSchema)
    .max(20)
    .default([])
    .describe(
      "One value for each of the question's mistakes, in the same order: fixed (said it right this time), repeated (made it again) or not_used (it did not come up).",
    ),
  newMistakes: z
    .array(examMistakeSchema)
    .max(20)
    .default([])
    .describe("Real mistakes that are not among the question's old ones."),
});

export type ExamInput = z.infer<typeof examSchema>;
export type ExamMistake = z.infer<typeof examMistakeSchema>;
export type ExamQuestion = z.infer<typeof examQuestionSchema>;
export type RetakeAnswer = z.infer<typeof retakeAnswerSchema>;
export type OldMistakeStatus = z.infer<typeof oldMistakeStatusSchema>;
