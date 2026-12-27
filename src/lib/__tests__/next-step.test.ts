import { describe, expect, it } from "vitest";
import { resolveNextStep } from "@/lib/daily-plan/next-step";

describe("resolveNextStep", () => {
  it("shows a loading state before the first summary arrives", () => {
    expect(resolveNextStep(true, null)).toEqual({ kind: "loading" });
  });

  it("asks for first words when the deck is empty instead of linking to an empty review", () => {
    expect(
      resolveNextStep(false, { dueCardsCount: 0, totalCardsCount: 0 }),
    ).toEqual({ kind: "empty-deck" });
  });

  const path = (over: object) => resolveNextStep(false, { dueCardsCount: 0, totalCardsCount: 80, ...over });

  it("starts with the due reviews and a realistic time estimate", () => {
    expect(path({ dueCardsCount: 30 })).toEqual({
      kind: "path",
      review: { due: 30, minutes: 4, done: false },
      quiz: null,
      speak: { talks: 0, goal: 1, done: false, sayAgain: false },
      next: "review",
    });
    expect(path({ dueCardsCount: 1 })).toMatchObject({ review: { minutes: 1 } });
  });

  it("moves on to speaking, then to nothing", () => {
    expect(path({})).toMatchObject({ review: { done: true }, next: "speak" });
    expect(path({ talksToday: 1 })).toMatchObject({ next: null });
    expect(path({ dueCardsCount: 3, talksToday: 1 })).toMatchObject({ next: "review" });
  });

  it("asks for a second conversation when there is a lesson to talk about", () => {
    const withLesson = (itemCount: number, talksToday: number) =>
      path({ talksToday, courseHome: { courseCount: 1, quiz: null, continueLesson: { itemCount } } });
    expect(withLesson(5, 1)).toMatchObject({ next: "speak", speak: { talks: 1, goal: 2, done: false } });
    expect(withLesson(5, 2)).toMatchObject({ next: null, speak: { done: true } });
    expect(withLesson(0, 1)).toMatchObject({ next: null, speak: { goal: 1, done: true } });
  });

  it("asks to say it again only after a conversation, not after a journal entry", () => {
    const afterOne = (conversationsToday: number, itemCount = 5) =>
      path({ talksToday: 1, conversationsToday, courseHome: { courseCount: 1, quiz: null, continueLesson: { itemCount } } });
    expect(afterOne(1)).toMatchObject({ next: "speak", speak: { sayAgain: true } });
    expect(afterOne(0)).toMatchObject({ next: "speak", speak: { sayAgain: false } });
    expect(afterOne(1, 0)).toMatchObject({ next: null, speak: { sayAgain: false } });
  });

  it("puts a lesson's quiz between reviewing and speaking", () => {
    const withQuiz = (done: boolean) => ({
      courseHome: { courseCount: 1, continueLesson: null, quiz: { lessonId: "l", lessonTitle: "Risk", done } },
    });
    expect(path({ dueCardsCount: 3, ...withQuiz(false) })).toMatchObject({ next: "review" });
    expect(path(withQuiz(false))).toMatchObject({ next: "quiz", quiz: { lessonId: "l", done: false } });
    expect(path(withQuiz(true))).toMatchObject({ next: "speak" });
    expect(path({ ...withQuiz(false), talksToday: 1 })).toMatchObject({ next: "quiz" });
  });

  it("does not reopen the review step for cards already seen today", () => {
    expect(path({ dueCardsCount: 5, secondLookCount: 5 })).toMatchObject({
      review: { due: 5, done: true },
      next: "speak",
    });
    expect(path({ dueCardsCount: 6, secondLookCount: 5 })).toMatchObject({ next: "review" });
  });

  it("does not claim reviews are done when the plan failed to load", () => {
    expect(resolveNextStep(false, null)).toEqual({ kind: "unknown" });
  });

  it("does not claim an empty deck when the total is unknown", () => {
    expect(resolveNextStep(false, { dueCardsCount: 0 })).toMatchObject({ kind: "path" });
  });
});
