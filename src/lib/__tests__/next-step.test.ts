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

  it("prioritises due reviews with a realistic time estimate", () => {
    expect(
      resolveNextStep(false, { dueCardsCount: 30, totalCardsCount: 80 }),
    ).toEqual({ kind: "review", due: 30, minutes: 4 });
    expect(
      resolveNextStep(false, { dueCardsCount: 1, totalCardsCount: 1 }),
    ).toEqual({ kind: "review", due: 1, minutes: 1 });
  });

  it("moves on to speaking once reviews are done", () => {
    expect(
      resolveNextStep(false, { dueCardsCount: 0, totalCardsCount: 12 }),
    ).toEqual({ kind: "caught-up" });
  });

  it("does not claim reviews are done when the plan failed to load", () => {
    expect(resolveNextStep(false, null)).toEqual({ kind: "unknown" });
  });

  it("does not claim an empty deck when the total is unknown", () => {
    expect(resolveNextStep(false, { dueCardsCount: 0 })).toEqual({
      kind: "caught-up",
    });
  });
});
