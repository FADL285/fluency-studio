import { describe, expect, it } from "vitest";
import { orderNewCards, type NewCardFacts } from "@/lib/fsrs/new-card-order";
import { DEFAULT_CEFR_BY_SKILL, knownLevel, sameLevelForAllSkills } from "@/lib/levels";

type TestCard = NewCardFacts & { id: string };

const inCourse = (id: string, course: string, lessonPosition = 1): TestCard => ({
  id,
  course: { id: course, lessonPosition },
  cefrLevel: "C2",
});
const outside = (id: string, cefrLevel: NewCardFacts["cefrLevel"]): TestCard => ({ id, course: null, cefrLevel });
const order = (cards: TestCard[], startedToday: Record<string, number> = {}, firstCourseId?: string) =>
  orderNewCards(cards, (card) => card, {
    learnerLevel: "B1",
    startedToday: new Map(Object.entries(startedToday)),
    firstCourseId,
  }).map(({ id }) => id);

describe("orderNewCards", () => {
  it("starts with the course of today's lesson, without giving it more places", () => {
    const cards = [inCourse("a1", "a"), inCourse("a2", "a"), inCourse("b1", "b"), inCourse("b2", "b")];
    expect(order(cards, {}, "b")).toEqual(["b1", "a1", "b2", "a2"]);
    expect(order(cards, { b: 1 }, "b")).toEqual(["a1", "b1", "a2", "b2"]);
  });

  it("gives every course the same share, whatever is waiting or was saved first", () => {
    const work = Array.from({ length: 26 }, (_, i) => inCourse(`work-${i}`, "business"));
    const level9 = Array.from({ length: 178 }, (_, i) => inCourse(`level9-${i}`, "level-9"));
    const today = order([...work, ...level9]).slice(0, 14);
    expect(today.filter((id) => id.startsWith("work"))).toHaveLength(7);
    expect(today.filter((id) => id.startsWith("level9"))).toHaveLength(7);
  });

  it("hands the places of a finished course to the other one", () => {
    expect(order([inCourse("a1", "a"), inCourse("b1", "b"), inCourse("b2", "b"), inCourse("b3", "b")])).toEqual([
      "a1",
      "b1",
      "b2",
      "b3",
    ]);
  });

  it("continues with the next course when the queue is loaded again mid-day", () => {
    const cards = [inCourse("a2", "a"), inCourse("b1", "b"), inCourse("b2", "b")];
    expect(order(cards, { a: 1 })).toEqual(["b1", "a2", "b2"]);
  });

  it("keeps the shares equal after a course ran out earlier today", () => {
    const many = (course: string) => Array.from({ length: 20 }, (_, i) => inCourse(`${course}${i}`, course));
    const rest = order([...many("a"), ...many("c")], { a: 1, b: 1 }).slice(0, 13);
    expect(rest.filter((id) => id.startsWith("a"))).toHaveLength(6);
    expect(rest.filter((id) => id.startsWith("c"))).toHaveLength(7);
  });

  it("follows the lessons of a course", () => {
    expect(order([inCourse("second", "a", 2), inCourse("first", "a", 1)])).toEqual(["first", "second"]);
  });

  it("puts course words before any other word, even when they are harder", () => {
    expect(order([outside("easy", "B1"), inCourse("hard", "a")])).toEqual(["hard", "easy"]);
  });

  it("orders words from outside the courses by the learner's level and keeps the hard ones", () => {
    const cards = [
      outside("c2", "C2"),
      outside("c1", "C1"),
      outside("a1", "A1"),
      outside("a2", "A2"),
      outside("b2", "B2"),
      outside("b1", "B1"),
    ];
    expect(order(cards)).toEqual(["b1", "b2", "a2", "a1", "c1", "c2"]);
  });
});

it("keeps words from outside the courses by due date while the level is unknown", () => {
  const cards = [outside("a2", "A2"), outside("c1", "C1"), outside("b2", "B2")];
  const ordered = orderNewCards(cards, (card) => card, { learnerLevel: null });
  expect(ordered.map(({ id }) => id)).toEqual(["a2", "c1", "b2"]);
});

describe("the learner's level", () => {
  it("is a guess until it is measured or picked", () => {
    expect(knownLevel(undefined)).toBeNull();
    expect(knownLevel({ ...DEFAULT_CEFR_BY_SKILL })).toBeNull();
    expect(knownLevel(sameLevelForAllSkills("B2"))).toBe("B2");
  });

  it("is what the last test reported, not the average of its skills", () => {
    expect(knownLevel({ reading: "B2", listening: "C2", writing: "C2", speaking: "C2", overall: "C2" })).toBe("C2");
    expect(knownLevel({ reading: "B2", listening: "C2", writing: "C1", speaking: "B2", overall: "C2" })).toBe("C2");
  });

  it("is the average for a profile saved before the overall level was kept", () => {
    expect(knownLevel({ reading: "C1", listening: "C1", writing: "B2", speaking: "C1", grammar: "A1" })).toBe("C1");
  });
});
