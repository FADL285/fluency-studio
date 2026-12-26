import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addGrammarToLessonForUser,
  addWordsToLessonForUser,
  computeProgress,
  courseCardKey,
  createCourseForUser,
  createLessonForUser,
  deleteCourseForUser,
  getCourseDetailForUser,
  getCourseHomeForUser,
  getLessonDetailForUser,
  getScopedCardKeys,
  listCoursesForUser,
} from "@/lib/courses/store";
import { addDemoUser } from "@/lib/__tests__/fixtures/demo-user";

const USER = "course-test-user";

describe("computeProgress", () => {
  const now = new Date("2026-12-18T10:00:00Z");

  it("counts words, grammar, due and well-remembered cards once each", () => {
    const items = [
      { itemType: "vocab" as const, itemId: "a" },
      { itemType: "vocab" as const, itemId: "a" },
      { itemType: "vocab" as const, itemId: "b" },
      { itemType: "grammar" as const, itemId: "g" },
    ];
    const cards = new Map([
      [courseCardKey("vocab", "a"), { due: "2026-12-17T00:00:00Z", scheduledDays: 1, state: 2 }],
      [courseCardKey("vocab", "b"), { due: "2026-12-30T00:00:00Z", scheduledDays: 12, state: 2 }],
      [courseCardKey("grammar", "g"), { due: "2026-12-18T09:00:00Z", scheduledDays: 0, state: 0 }],
    ]);
    expect(computeProgress(items, cards, now)).toEqual({
      wordCount: 2,
      grammarCount: 1,
      dueCount: 2,
      newCount: 1,
      learnedCount: 1,
    });
  });
});

describe("course store (Local Demo Mode)", () => {
  beforeEach(async () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("GEMINI_API_KEY", "");
    await addDemoUser(USER);
  });

  it("creates a course with lessons, words and grammar, and scopes review to them", async () => {
    const course = await createCourseForUser(USER, { title: "General English B1", provider: "" });
    expect(course.provider).toBeNull();

    const lesson1 = await createLessonForUser(USER, course.id, "Present perfect");
    const lesson2 = await createLessonForUser(USER, course.id, "Phrasal verbs");
    expect([lesson1.position, lesson2.position]).toEqual([1, 2]);

    const words = await addWordsToLessonForUser(USER, lesson1.id, [
      { term: "commute" },
      { term: "get used to", meaning: "يتعوّد على" },
      { term: "Commute" },
    ]);
    expect(words.failed).toEqual([]);
    expect(words.added + words.alreadySaved).toBe(2);

    const note = await addGrammarToLessonForUser(USER, lesson1.id, {
      title: "Present perfect",
      explanation: "have/has + past participle",
      examples: ["I have lived here for five years."],
    });
    expect(note.commonMistakesAr).toBe("");

    const detail = await getLessonDetailForUser(USER, lesson1.id);
    expect(detail.words.map((w) => w.term.toLowerCase())).toEqual(
      expect.arrayContaining(["commute", "get used to"]),
    );
    expect(detail.grammar).toHaveLength(1);
    expect(detail.lesson.wordCount).toBe(2);
    expect(detail.lesson.grammarCount).toBe(1);

    const lessonScope = await getScopedCardKeys(USER, { lessonId: lesson1.id });
    expect(lessonScope?.label).toBe("Present perfect");
    expect(lessonScope?.keys.has(courseCardKey("grammar", note.id))).toBe(true);
    expect(lessonScope?.keys.size).toBe(3);
    expect((await getScopedCardKeys(USER, { lessonId: lesson2.id }))?.keys.size).toBe(0);
    expect(await getScopedCardKeys("someone-else", { courseId: course.id })).toBeNull();

    const courseDetail = await getCourseDetailForUser(USER, course.id);
    expect(courseDetail.lessons.map((l) => l.title)).toEqual(["Present perfect", "Phrasal verbs"]);

    const home = await getCourseHomeForUser(USER);
    expect(home.courseCount).toBeGreaterThanOrEqual(1);
    expect(home.continueLesson?.lessonId).toBe(lesson1.id);

    await deleteCourseForUser(USER, course.id);
    expect((await listCoursesForUser(USER)).some((c) => c.id === course.id)).toBe(false);
    await expect(getLessonDetailForUser(USER, lesson1.id)).rejects.toThrow("Lesson not found.");
  });
});
