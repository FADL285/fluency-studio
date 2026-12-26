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
      speak: { done: false },
      next: "review",
    });
    expect(path({ dueCardsCount: 1 })).toMatchObject({ review: { minutes: 1 } });
  });

  it("moves on to speaking, then to nothing", () => {
    expect(path({})).toMatchObject({ review: { done: true }, next: "speak" });
    expect(path({ spokeToday: true })).toMatchObject({ next: null });
    expect(path({ dueCardsCount: 3, spokeToday: true })).toMatchObject({ next: "review" });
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
