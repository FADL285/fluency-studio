import "server-only";
import { createHash } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { after } from "next/server";
import { z } from "zod";
import { indexImportedItems } from "@/lib/capture/bulk-capture";
import { cefrLevelSchema } from "@/lib/capture/schemas";
import { addLessonForUser } from "@/lib/courses/add-lesson";
import { MAX_GRAMMAR_PER_SESSION, isPublicWebUrl } from "@/lib/courses/extract";
import { MAX_WORDS_PER_PASTE } from "@/lib/courses/parse";
import {
  CourseNotFoundError,
  getLessonDetailForUser,
  listCourseDetailsForUser,
  listCoursesForUser,
} from "@/lib/courses/store";
import { MAX_QUIZ_SEC, QuizConflictError, saveLessonQuiz } from "@/lib/courses/quiz-store";
import { studyDayKey } from "@/lib/daily-plan/activity";
import { reviewCardForUser } from "@/lib/fsrs/review-card";
import { loadReviewQueue } from "@/lib/fsrs/review-queue";
import { wasJustForgotten } from "@/lib/fsrs/scheduler";
import { needsTeaching } from "@/lib/fsrs/teach-first";
import { fail, ok } from "@/lib/mcp/answer";
import { getKnownLevel } from "@/lib/profile/known-level";
import { getReminderTimeZone } from "@/lib/reminders/store";
import type { FsrsDueCardView, FsrsItemType } from "@/lib/types/domain";

const id = z.string().trim().min(1).max(100);

const addLessonSchema = z.object({
  courseId: id.optional().describe("Only to choose between courses with the same title: the course's id from list_courses."),
  lessonId: id
    .optional()
    .describe("To add more to this exact lesson: its id from an earlier add_lesson answer or list_courses."),
  courseTitle: z.string().trim().min(1).max(120).describe("The course's title, as list_courses returns it."),
  createCourse: z
    .boolean()
    .optional()
    .describe("Set to true only to start a new course, when list_courses doesn't have it."),
  provider: z.string().trim().max(120).optional().describe("Who gives the course. Used only for a new course."),
  lessonTitle: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .describe("The lesson's title. If the course already has this lesson, the items are added to it."),
  sourceUrl: z.string().trim().max(2000).optional().describe("Public link to the lesson's slides or page."),
  words: z
    .array(
      z.object({
        term: z.string().trim().min(1).max(80).describe("English word or phrase, in its base form."),
        meaningAr: z.string().trim().min(1).max(200).describe("Short meaning in Egyptian Arabic."),
        exampleEn: z.string().trim().max(300).optional().describe("English example sentence from the lesson."),
        ipa: z.string().trim().max(120).optional(),
        cefrLevel: cefrLevelSchema.optional(),
      }),
    )
    .max(MAX_WORDS_PER_PASTE)
    .optional(),
  grammar: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(160).describe('Name of the rule, such as "First conditional".'),
        explanationAr: z.string().trim().min(1).max(4000).describe("The rule explained in Egyptian Arabic."),
        examples: z.array(z.string().trim().min(1).max(300)).max(6).describe("English example sentences."),
      }),
    )
    .max(MAX_GRAMMAR_PER_SESSION)
    .optional(),
});

const dueReviewsSchema = z.object({
  limit: z.number().int().positive().max(50).optional().describe("Cards to return, 10 by default."),
  courseId: id.optional().describe("Only this course's cards."),
  lessonId: id.optional().describe("Only this lesson's cards."),
  includeListening: z
    .boolean()
    .optional()
    .describe("Set to true only in a voice chat, to add cards where the learner hears the term and says what it is."),
});

const recordReviewSchema = z.object({
  cardId: id.describe("cardId from get_due_reviews."),
  reviewCount: z.number().int().nonnegative().describe("The card's reviewCount from get_due_reviews, or from record_review when asking it again."),
  rating: z
    .enum(["again", "hard", "good", "easy"])
    .describe("again: forgot or wrong. hard: right with real effort. good: right. easy: right at once."),
});

const lessonQuizSchema = z
  .object({
    lessonId: id.describe("The lesson's id from get_today_plan or list_courses."),
    quizId: id
      .optional()
      .describe("A random id you make up for this quiz. If you have to send the result again, send the same one, so it is saved once."),
    correct: z.number().int().nonnegative().describe("Questions answered right at the first try."),
    total: z.number().int().positive().max(50).describe("Questions asked."),
    missed: z
      .array(z.object({ itemType: z.enum(["vocab", "grammar"]), itemId: id }))
      .max(50)
      .default([])
      .describe('Words ("vocab") and rules ("grammar") missed at the first try, with their id from get_lesson.'),
    durationMinutes: z.number().min(0).max(MAX_QUIZ_SEC / 60).describe("About how long the quiz took."),
  })
  .refine(({ correct, total }) => correct <= total, { message: "correct can't be more than total." });

/** What the learner has to do for each kind of card. */
const ASK: Partial<Record<FsrsItemType, string>> = {
  vocab: "Show the English term and ask what it means.",
  vocab_reverse: "Give the Arabic meaning and ask for the English term.",
  vocab_listen: "Say the term aloud without showing it, and ask what it is and what it means.",
  grammar: "Give one of its examples with a word left out, or name the rule, and ask the learner to complete it or make a sentence of their own. Don't ask only for the rule's name.",
};

function toReviewCard({ card, vocab, grammar }: FsrsDueCardView) {
  const shared = {
    cardId: card.id,
    teachFirst: needsTeaching(card),
    ask: ASK[card.itemType],
    reviewCount: card.reps,
    lapses: card.lapses,
  };
  if (vocab) {
    return {
      ...shared,
      ...(vocab.type === "correction"
        ? { ask: "Show the learner's old mistake (in explanationAr) and ask for the correct sentence (term)." }
        : {}),
      kind: card.itemType,
      term: vocab.term,
      type: vocab.type,
      ipa: vocab.ipa,
      meaningAr: vocab.primaryMeaningAr,
      explanationAr: vocab.nuanceAr,
      examples: vocab.examples,
      contexts: vocab.sourceContexts.map((context) => context.sentence),
    };
  }
  if (grammar) {
    return {
      ...shared,
      kind: card.itemType,
      title: grammar.title,
      explanationAr: grammar.explanationAr,
      examples: grammar.examples,
    };
  }
  return null;
}

/** Courses, lessons and reviews for assistants that study with the learner. */
export function registerStudyTools(server: McpServer, userId: string): void {
  server.registerTool(
    "list_courses",
    {
      title: "List Courses and Lessons",
      description:
        "List the learner's courses with their lessons, word and grammar counts, items not met in review yet (newCount), cards due now and the last quiz. Use it before add_lesson, to reuse a course and not add a lesson twice.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const details = await listCourseDetailsForUser(userId);
      return ok({
        courses: details.map(({ course, lessons }) => ({
          id: course.id,
          title: course.title,
          provider: course.provider,
          lessons: lessons.map(({ id: lessonId, title, wordCount, grammarCount, newCount, dueCount, learnedCount, lastQuiz }) => ({
            id: lessonId,
            title,
            wordCount,
            grammarCount,
            newCount,
            dueCount,
            learnedCount,
            lastQuiz,
          })),
        })),
      });
    },
  );

  server.registerTool(
    "get_lesson",
    {
      title: "Read a Lesson",
      description: "Read the words and grammar rules saved in one lesson. Get lessonId from list_courses.",
      inputSchema: z.object({ lessonId: id }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ lessonId }) => {
      let detail;
      try {
        detail = await getLessonDetailForUser(userId, lessonId);
      } catch (error) {
        if (error instanceof CourseNotFoundError) return fail(`${error.message} Use list_courses to find it.`);
        throw error;
      }
      const { course, lesson, words, grammar } = detail;
      return ok({
        course,
        lesson: { id: lesson.id, title: lesson.title, newCount: lesson.newCount, dueCount: lesson.dueCount, learnedCount: lesson.learnedCount, lastQuiz: lesson.lastQuiz },
        words: words.map((word) => ({
          id: word.id,
          term: word.term,
          ipa: word.ipa,
          cefrLevel: word.cefrLevel,
          meaningAr: word.primaryMeaningAr,
          contexts: word.sourceContexts.map((context) => context.sentence),
        })),
        grammar: grammar.map((rule) => ({
          id: rule.id,
          title: rule.title,
          explanationAr: rule.explanationAr,
          examples: rule.examples.map((example) => example.sentenceEn),
        })),
      });
    },
  );

  server.registerTool(
    "save_lesson_quiz",
    {
      title: "Save a Lesson Quiz",
      description:
        "Save a short quiz you just gave the learner at the end of a lesson, like the one in the app. Read the lesson with get_lesson and ask about 8 questions, one at a time: give the Arabic meaning and ask for the English word, leave a word out of a sentence, or give one of a rule's sentences out of order. Come back to a missed one at the end, but count only first tries. Call this once, when the quiz is over. What they missed comes back sooner in review.",
      inputSchema: lessonQuizSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ durationMinutes, quizId, ...quiz }) => {
      // Without an id from the assistant, a call repeated on the same day is known by its content.
      const key = JSON.stringify(
        quizId ? [userId, quizId] : [userId, studyDayKey(new Date()), quiz.lessonId, quiz.correct, quiz.total, quiz.missed],
      );
      try {
        const saved = await saveLessonQuiz(userId, {
          ...quiz,
          id: `assistant-${createHash("sha256").update(key).digest("hex")}`,
          durationSec: durationMinutes * 60,
        });
        return ok({ status: saved ? "saved" : "already_saved" });
      } catch (error) {
        if (error instanceof QuizConflictError) return fail("Another result was saved with this quizId. Make up a new one for each quiz.");
        if (error instanceof CourseNotFoundError) return fail(`${error.message} Use list_courses to find it.`);
        throw error;
      }
    },
  );

  server.registerTool(
    "add_lesson",
    {
      title: "Add a Lesson to a Course",
      description: `Save a whole lesson into one of the learner's courses: its words with Egyptian Arabic meanings, and its grammar rules with examples. New items enter the learner's spaced review; items they already have are linked to the lesson, not duplicated. Up to ${MAX_WORDS_PER_PASTE} words and ${MAX_GRAMMAR_PER_SESSION} rules per call: for a bigger lesson, or to retry items that failed, call again with the same titles and the lesson's id.`,
      inputSchema: addLessonSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ words = [], grammar = [], sourceUrl, ...lesson }) => {
      if (words.length + grammar.length === 0) return fail("Nothing to save. Send words, grammar or both.");

      let result;
      try {
        result = await addLessonForUser(
          userId,
          {
            ...lesson,
            sourceUrl: sourceUrl && isPublicWebUrl(sourceUrl) ? sourceUrl : undefined,
            words: words.map((word) => ({ ...word, exampleEn: word.exampleEn ?? "" })),
            grammar,
          },
          { onSaved: (ids) => after(() => indexImportedItems(userId, ids)) },
        );
      } catch (error) {
        if (error instanceof CourseNotFoundError) return fail(`${error.message} Use list_courses to find it.`);
        throw error;
      }
      if (!result) {
        const titles = (await listCoursesForUser(userId)).map((course) => `"${course.title}"`);
        return fail(
          `Nothing was saved: there is no course called "${lesson.courseTitle}". ${
            titles.length > 0 ? `The learner's courses: ${titles.join(", ")}.` : "The learner has no courses yet."
          } Use one of those titles, or set createCourse to true for a new course.`,
        );
      }

      const { course, saved } = result;
      const failed = [
        ...saved.failedWords.map((word) => word.term),
        ...saved.failedGrammar.map((rule) => rule.title),
      ];
      return ok({
        status: failed.length > 0 ? "partly_saved" : "saved",
        course,
        lesson: result.lesson,
        wordsAdded: saved.wordsAdded,
        grammarAdded: saved.grammarAdded,
        alreadyInReview: saved.linked + saved.wordsAlreadySaved,
        ...(failed.length > 0 ? { failed } : {}),
      });
    },
  );

  server.registerTool(
    "get_due_reviews",
    {
      title: "Get Due Reviews",
      description:
        "Get the cards the learner should review now, within their daily limit of new cards, to quiz them in chat. The cards come in the same order as in the app, so ask them in that order: started cards first, then new ones from all their courses in equal shares, then other words by their level. learnerLevel is null until they pick a level or take a test. A card with teachFirst true is new to the learner: teach it before you ask about it, as the app does. Show the term or rule with its meaning and one or two examples, go on with about 4 other cards, then ask. Teaching is not a review, so record only their answer. Every other card: ask first, and don't show the answer before the learner tries. After each answer, save the result with record_review.",
      inputSchema: dueReviewsSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ limit = 10, courseId, lessonId, includeListening = false }) => {
      const timeZone = await getReminderTimeZone(userId);
      const [queue, learnerLevel] = await Promise.all([
        loadReviewQueue(userId, { timeZone, courseId, lessonId, skipListening: !includeListening }),
        getKnownLevel(userId),
      ]);
      if (!queue) return fail("Course or lesson not found. Use list_courses to find it.");
      return ok({
        learnerLevel,
        totalDue: queue.totalDue,
        newCardsWaitingForLaterDays: queue.newHeldBack,
        cards: queue.dueCards.map(toReviewCard).filter((card) => card !== null).slice(0, limit),
      });
    },
  );

  server.registerTool(
    "record_review",
    {
      title: "Record a Review Result",
      description:
        "Save how well the learner answered one card from get_due_reviews, and schedule its next review. Call it once per answer, only after the learner really answered. A card rated again comes back in the same session, as in the app: ask it once more after a few other cards, until the learner gets it right. Repeating a call never rates the card twice.",
      inputSchema: recordReviewSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ cardId, reviewCount, rating }) => {
      const result = await reviewCardForUser(userId, { cardId, rating, expectedReps: reviewCount, onlyIfDue: true });
      const askAgain = {
        cardId,
        reviewCount: reviewCount + 1,
        when: "After about 4 other cards, or at the end if fewer are left. Don't wait for nextReviewDue.",
      };
      if (result.status === "not_found") return fail("Card not found. Use cardId from get_due_reviews.");
      if (result.status !== "reviewed") {
        const reason =
          result.status === "duplicate"
            ? "This answer was already recorded, or the card was reviewed elsewhere since. Don't send it again."
            : "This card isn't due yet.";
        // The first answer to this call may have been lost, and with it the ask to try again.
        const stillForgotten =
          rating === "again" && result.card.reps === reviewCount + 1 && wasJustForgotten(result.card);
        return ok({
          status: "not_recorded",
          reason,
          nextReviewDue: result.card.due,
          ...(stillForgotten ? { askAgain } : {}),
        });
      }
      return ok({
        status: "recorded",
        rating,
        nextReviewDue: result.card.due,
        ...(rating === "again" ? { askAgain } : {}),
      });
    },
  );
}
