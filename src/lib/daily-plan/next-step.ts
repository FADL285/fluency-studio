import type { DailyPlanSummary } from "@/lib/types/domain";

export type TodayStep = "review" | "quiz" | "speak";

export type NextStep =
  | { kind: "loading" }
  | { kind: "empty-deck" }
  | {
      kind: "path";
      review: { due: number; minutes: number; done: boolean };
      /** The lesson quiz, on days that have one. */
      quiz: { lessonId: string; lessonTitle: string; done: boolean } | null;
      /** Talking twice about a lesson, the second time with the corrections; once without a lesson. */
      speak: {
        talks: number;
        goal: 1 | 2;
        done: boolean;
        /** The next talk returns to today's first conversation. A journal entry has none to return to. */
        sayAgain: boolean;
      };
      /** The step to do now, or null when today's path is finished. */
      next: TodayStep | null;
    }
  | { kind: "unknown" };

/** Average seconds to flip and rate one card. */
const SECONDS_PER_CARD = 8;

/**
 * Today's path: review the cards, take the quiz of a lesson that is ready for
 * one, then speak about the lesson twice. An empty deck gets its
 * first words instead. Cards remembered today that come back after their ten-minute step don't
 * reopen the review step; a forgotten one does.
 */
export function resolveNextStep(
  loading: boolean,
  summary: Pick<
    DailyPlanSummary,
    "dueCardsCount" | "secondLookCount" | "totalCardsCount" | "talksToday" | "conversationsToday" | "courseHome"
  > | null,
): NextStep {
  if (!summary) return loading ? { kind: "loading" } : { kind: "unknown" };
  if (summary.totalCardsCount === 0) return { kind: "empty-deck" };
  const due = summary.dueCardsCount;
  const reviewDone = due - (summary.secondLookCount ?? 0) <= 0;
  const quiz = summary.courseHome?.quiz ?? null;
  const talks = summary.talksToday ?? 0;
  const goal = (summary.courseHome?.continueLesson?.itemCount ?? 0) > 0 ? 2 : 1;
  const speakDone = talks >= goal;
  return {
    kind: "path",
    review: {
      due,
      minutes: Math.max(1, Math.ceil((due * SECONDS_PER_CARD) / 60)),
      done: reviewDone,
    },
    quiz,
    speak: { talks, goal, done: speakDone, sayAgain: !speakDone && summary.conversationsToday === 1 },
    next: !reviewDone ? "review" : quiz && !quiz.done ? "quiz" : !speakDone ? "speak" : null,
  };
}
