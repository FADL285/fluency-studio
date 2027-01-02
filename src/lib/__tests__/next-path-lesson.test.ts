import { describe, expect, it } from "vitest";
import { nextPathLesson } from "@/lib/curriculum/next-path-lesson";
import { ALL_SEED_UNITS } from "@/lib/db/seed-data";

const next = (level: "A1" | "B1" | "C2", ...done: string[]) => nextPathLesson(ALL_SEED_UNITS, level, new Set(done));

describe("nextPathLesson", () => {
  it("starts at the learner's level", () => {
    expect(next("A1")).toMatchObject({ unitId: "gen-a1-1" });
    expect(next("B1")).toMatchObject({ unitId: "gen-b1-1", cefrLevel: "B1" });
  });

  it("skips finished lessons and moves up when a level is finished", () => {
    expect(next("B1", "gen-b1-1")).toMatchObject({ unitId: "gen-b1-2" });
    const allB1 = [1, 2, 3, 4, 5].map((n) => `gen-b1-${n}`);
    expect(next("B1", ...allB1)).toMatchObject({ unitId: "gen-b2-1" });
  });

  it("has nothing left after the last lesson", () => {
    expect(next("C2", ...[1, 2, 3, 4, 5].map((n) => `gen-c2-${n}`))).toBeNull();
  });
});
