import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SlideImportError,
  fetchPresentationText,
  importSessionForUser,
} from "@/features/courses/import";
import {
  createCourseForUser,
  getLessonDetailForUser,
} from "@/features/courses/store";

const deck = `<html><head><title>Level 8 · Session 7</title></head><body>
  <h2>Vocabulary</h2><p>worry about</p><p>look on the bright side</p>
  ${"<p>Life experience is what you learn from doing things.</p>".repeat(5)}
</body></html>`;

function htmlResponse(body: string, status = 200, headers: Record<string, string> = {}) {
  return new Response(body, { status, headers: { "content-type": "text/html", ...headers } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchPresentationText", () => {
  it("returns the deck text for an allowed link", async () => {
    const fetchMock = vi.fn().mockResolvedValue(htmlResponse(deck));
    vi.stubGlobal("fetch", fetchMock);
    const text = await fetchPresentationText("https://level-8-session-7.gamma.site/");
    expect(text.startsWith("Level 8 · Session 7\nVocabulary\nworry about")).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://level-8-session-7.gamma.site/",
      expect.objectContaining({ redirect: "manual" }),
    );
  });

  it("refuses other hosts without fetching", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchPresentationText("https://example.com/slides")).rejects.toBeInstanceOf(
      SlideImportError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("follows redirects only within the allowed hosts", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(htmlResponse("", 302, { location: "/docs/abc" }))
        .mockResolvedValueOnce(htmlResponse(deck)),
    );
    await expect(fetchPresentationText("https://gamma.app/x")).resolves.toContain("worry about");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(htmlResponse("", 302, { location: "http://169.254.169.254/" })),
    );
    await expect(fetchPresentationText("https://gamma.app/x")).rejects.toThrow(/points somewhere else/);
  });

  it("asks for pasted text when the page has no readable text", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(htmlResponse("<div id=app></div>")));
    await expect(
      fetchPresentationText("https://view.genially.com/abc"),
    ).rejects.toMatchObject({ status: 422 });
  });
});

describe("importSessionForUser", () => {
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("GEMINI_API_KEY", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("creates the session as a lesson with its words and grammar", async () => {
    const user = "import-test-user";
    const course = await createCourseForUser(user, { title: "Level 8", provider: null });
    const result = await importSessionForUser(user, course.id, {
      title: "Session 7: Life experiences",
      words: [
        { term: "look on the bright side", meaningAr: "تبص للجانب الحلو", exampleEn: "Try to look on the bright side." },
        { term: "worry about", meaningAr: "يقلق من", exampleEn: "" },
      ],
      grammar: [
        {
          title: "First conditional",
          explanationAr: "If + present, will + verb لحاجة ممكن تحصل",
          examples: ["If it rains, we'll stay at home."],
        },
      ],
    });

    expect(result.wordsAdded + result.wordsAlreadySaved).toBe(2);
    expect(result.failedWords).toEqual([]);
    expect(result.failedGrammar).toEqual([]);
    expect(result.grammarAdded).toBe(1);

    const detail = await getLessonDetailForUser(user, result.lessonId);
    expect(detail.lesson.title).toBe("Session 7: Life experiences");
    expect(detail.words.map((w) => w.term).sort()).toEqual(["look on the bright side", "worry about"]);
    expect(detail.words.find((w) => w.term === "worry about")?.primaryMeaningAr).toBe("يقلق من");
    expect(detail.grammar[0]?.examples[0]?.sentenceEn).toBe("If it rains, we'll stay at home.");
  });
});

describe("importSessionForUser retry", () => {
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("GEMINI_API_KEY", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("adds a retry to the same lesson and refuses a lesson from another course", async () => {
    const user = "import-retry-user";
    const course = await createCourseForUser(user, { title: "Level 9", provider: null });
    const other = await createCourseForUser(user, { title: "Level 10", provider: null });
    const first = await importSessionForUser(user, course.id, {
      title: "Session 6",
      words: [{ term: "carry on", meaningAr: "يكمّل", exampleEn: "" }],
      grammar: [],
    });
    const retry = await importSessionForUser(user, course.id, {
      title: "Session 6",
      lessonId: first.lessonId,
      words: [],
      grammar: [{ title: "Modals", explanationAr: "must = لازم", examples: [] }],
    });
    expect(retry.lessonId).toBe(first.lessonId);
    const detail = await getLessonDetailForUser(user, first.lessonId);
    expect(detail.words).toHaveLength(1);
    expect(detail.grammar).toHaveLength(1);

    await expect(
      importSessionForUser(user, other.id, {
        title: "x",
        lessonId: first.lessonId,
        words: [],
        grammar: [{ title: "Modals", explanationAr: "must = لازم", examples: [] }],
      }),
    ).rejects.toThrow();
  });
});
