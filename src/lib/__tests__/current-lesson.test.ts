import { describe, expect, it } from "vitest";
import { pickCurrentLesson, type LessonStanding } from "@/lib/courses/current-lesson";

const lesson = (courseId: string, position: number, openCount: number, updated = 0): LessonStanding => ({
  id: `${courseId}${position}`,
  courseId,
  position,
  itemCount: 5,
  openCount,
  updatedAt: new Date(updated),
});
const pick = (lessons: LessonStanding[], day = 0) => pickCurrentLesson(lessons, day)?.id ?? null;

describe("pickCurrentLesson", () => {
  it("is the first lesson with something new, not the one edited last", () => {
    expect(pick([lesson("a", 3, 5, 99), lesson("a", 1, 0), lesson("a", 2, 1)])).toBe("a2");
  });

  it("gives each course its turn by day, and skips a finished one", () => {
    const lessons = [lesson("b", 1, 5), lesson("a", 1, 5), lesson("a", 2, 5)];
    expect([0, 1, 2, 3].map((day) => pick(lessons, day))).toEqual(["a1", "b1", "a1", "b1"]);
    expect([0, 1].map((day) => pick([lesson("a", 1, 5), lesson("b", 1, 0)], day))).toEqual(["a1", "a1"]);
  });

  it("falls back to the lesson used last, one with content if there is any", () => {
    expect(pick([lesson("a", 1, 0, 5), lesson("a", 2, 0, 9), { ...lesson("a", 3, 0, 20), itemCount: 0 }])).toBe("a2");
    expect(pick([])).toBeNull();
  });
});
