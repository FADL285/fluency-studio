import { describe, expect, it } from "vitest";
import { LEVEL_QUESTIONS, levelCheckStep } from "@/lib/start/level-check";
import { CEFR_LEVELS } from "@/lib/levels";

const right = (count: number) => Array<boolean>(count).fill(true);

describe("level check", () => {
  it("has three questions per level, each with its answer among four different options", () => {
    for (const level of CEFR_LEVELS) {
      expect(LEVEL_QUESTIONS.filter((question) => question.level === level)).toHaveLength(3);
    }
    for (const { options, answer } of LEVEL_QUESTIONS) {
      expect(new Set(options).size).toBe(4);
      expect(options).toContain(answer);
    }
    expect(new Set(LEVEL_QUESTIONS.map((question) => question.id)).size).toBe(LEVEL_QUESTIONS.length);
  });

  it("starts with the easiest question", () => {
    expect(levelCheckStep([])).toMatchObject({ kind: "question", number: 1, question: { level: "A1" } });
  });

  it("moves up after two right answers and asks a third question when they split", () => {
    expect(levelCheckStep(right(2))).toMatchObject({ question: { id: "a2-1" }, number: 3 });
    expect(levelCheckStep([true, false])).toMatchObject({ question: { id: "a1-3" } });
    expect(levelCheckStep([true, false, true])).toMatchObject({ question: { id: "a2-1" } });
  });

  it("stops at the first level missed twice and gives the last one passed", () => {
    expect(levelCheckStep([false, false])).toEqual({ kind: "result", level: "A1" });
    expect(levelCheckStep([...right(4), false, false])).toEqual({ kind: "result", level: "A2" });
    expect(levelCheckStep([...right(4), true, false, false])).toEqual({ kind: "result", level: "A2" });
    expect(levelCheckStep(right(12))).toEqual({ kind: "result", level: "C2" });
  });
});
