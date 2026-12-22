import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDemoUser } from "@/lib/__tests__/fixtures/demo-user";

// Simulate the word step failing as a whole (graph lookup or the final activity update).
vi.mock("@/lib/courses/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/courses/store")>();
  return {
    ...actual,
    addWordsForUser: vi.fn().mockRejectedValue(new Error("activity update failed")),
  };
});

const { importSessionForUser } = await import("@/lib/courses/import");
const { createCourseForUser, getLessonDetailForUser } = await import("@/lib/courses/store");

describe("importSessionForUser when the word step throws", () => {
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("GEMINI_API_KEY", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("keeps the lesson, saves the grammar and returns the words for a retry", async () => {
    const user = await addDemoUser("import-failure-user");
    const course = await createCourseForUser(user, { title: "Level 8", provider: null });
    const words = [{ term: "worry about", meaningAr: "يقلق من", exampleEn: "" }];
    const result = await importSessionForUser(user, course.id, {
      title: "Session 7",
      words,
      grammar: [{ title: "First conditional", explanationAr: "If + present, will", examples: [] }],
    });

    expect(result.failedWords).toEqual(words);
    expect(result.grammarAdded).toBe(1);
    const detail = await getLessonDetailForUser(user, result.lessonId!);
    expect(detail.lesson.title).toBe("Session 7");
    expect(detail.grammar).toHaveLength(1);
  });
});
