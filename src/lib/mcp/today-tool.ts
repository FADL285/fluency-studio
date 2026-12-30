import "server-only";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { resolveNextStep } from "@/lib/daily-plan/next-step";
import { buildDailyPlan } from "@/lib/daily-plan/summary";
import { fail, ok } from "@/lib/mcp/answer";
import { getProgressForUser } from "@/lib/progress/store";
import { getReminderTimeZone } from "@/lib/reminders/store";

/** What to do for each step of the path, in tools the assistant has. */
const DO_NEXT = {
  review: "Quiz them on their cards: get_due_reviews, then record_review after each answer.",
  quiz: "Quiz them on the lesson in quiz: get_lesson for its words and rules, about 8 questions, one at a time, then save_lesson_quiz.",
  speak: "Have a conversation that uses the lesson's words: get_speaking_plan, then save_speaking_session at the end. When speak.goal is 2 they talk twice. When speak.sayAgain is true they had the first conversation: get_speaking_plan returns secondRound with what to say better.",
  done: "Today's path is finished. Tell them so, and offer more speaking only if they want it.",
  "add-lesson": "They have no cards yet. Offer to save their first lesson with add_lesson, or a word with save_vocabulary_item.",
};

/** The Today page for assistants: the same lesson, steps and daily goal. */
export function registerTodayTool(server: McpServer, userId: string): void {
  server.registerTool(
    "get_today_plan",
    {
      title: "Get Today's Plan",
      description:
        "Get what the learner should do today, as their Today page shows it: the lesson whose turn it is, whether reviewing, the lesson quiz (on days that have one) and speaking are done, the next step, and minutes toward the daily goal (reviews, speaking, lesson quizzes, and listening in the app's Media section). Listening cards are not counted, because they need the app. Call it when they ask what to study, how today is going, or want to start studying without saying what.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const timeZone = await getReminderTimeZone(userId);
      const [summary, progress] = await Promise.all([
        // Listening cards need the app's audio, and get_due_reviews leaves them out as well.
        buildDailyPlan({ id: userId }, timeZone, { skipListening: true }),
        getProgressForUser({ id: userId }, new Date(), timeZone),
      ]);
      const step = resolveNextStep(false, summary);
      const lesson = summary.courseHome?.continueLesson ?? null;
      const shared = {
        lesson: lesson && { id: lesson.lessonId, title: lesson.lessonTitle, courseTitle: lesson.courseTitle },
        minutesToday: progress.today.minutes,
        speakingMinutesToday: progress.today.speakingMinutes,
        listeningMinutesToday: progress.today.listeningMinutes,
        quizMinutesToday: progress.today.quizMinutes,
        goalMinutes: progress.today.goalMinutes,
        streakDays: progress.streak,
      };
      if (step.kind === "empty-deck") return ok({ next: "add-lesson", doNext: DO_NEXT["add-lesson"], ...shared });
      if (step.kind !== "path") return fail("Could not load today's plan. Try again.");
      const next = step.next ?? "done";
      return ok({
        next,
        doNext: DO_NEXT[next],
        review: { cardsDue: step.review.due, aboutMinutes: step.review.minutes, done: step.review.done },
        quiz: step.quiz,
        speak: step.speak,
        ...shared,
      });
    },
  );
}
