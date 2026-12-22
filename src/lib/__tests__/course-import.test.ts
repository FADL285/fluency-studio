import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SlideImportError,
  fetchImportSource,
  annotatePreview,
  importForUser,
  importSessionForUser,
} from "@/lib/courses/import";
import {
  createCourseForUser,
  getLessonDetailForUser,
} from "@/lib/courses/store";
import { addDemoUser } from "@/lib/__tests__/fixtures/demo-user";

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

// DNS is mocked so tests never touch the network; "internal.example" resolves privately.
vi.mock("node:dns/promises", () => ({
  lookup: vi.fn(async (host: string) =>
    host === "internal.example" ? [{ address: "10.0.0.7", family: 4 }] : [{ address: "93.184.216.34", family: 4 }],
  ),
}));

describe("fetchImportSource", () => {
  it("returns the text of a web page", async () => {
    const fetchMock = vi.fn().mockResolvedValue(htmlResponse(deck));
    vi.stubGlobal("fetch", fetchMock);
    const source = await fetchImportSource("https://level-8-session-7.gamma.site/");
    expect(source.kind).toBe("text");
    expect(source.kind === "text" && source.text.startsWith("Level 8 · Session 7\nVocabulary\nworry about")).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://level-8-session-7.gamma.site/",
      expect.objectContaining({ redirect: "manual" }),
    );
  });

  it("passes a PDF through as a file, even when the server mislabels it", async () => {
    const pdf = new Uint8Array([...Buffer.from("%PDF-1.7\n"), 1, 2, 3]);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(pdf, { headers: { "content-type": "application/octet-stream" } })),
    );
    const source = await fetchImportSource("https://example.com/worksheet");
    expect(source).toEqual({ kind: "file", mimeType: "application/pdf", base64: Buffer.from(pdf).toString("base64") });
  });

  it("refuses private links without fetching", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchImportSource("http://127.0.0.1/admin")).rejects.toBeInstanceOf(SlideImportError);
    await expect(fetchImportSource("https://internal.example/")).rejects.toThrow(/public website/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("checks every redirect hop", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(htmlResponse("", 302, { location: "/docs/abc" }))
        .mockResolvedValueOnce(htmlResponse(deck)),
    );
    await expect(fetchImportSource("https://gamma.app/x")).resolves.toMatchObject({ kind: "text" });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(htmlResponse("", 302, { location: "http://169.254.169.254/" })),
    );
    await expect(fetchImportSource("https://gamma.app/x")).rejects.toThrow(/redirects somewhere/);
  });

  it("asks for pasted text when the page has no readable text", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(htmlResponse("<div id=app></div>")));
    await expect(fetchImportSource("https://view.genially.com/abc")).rejects.toMatchObject({ status: 422 });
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
    const user = await addDemoUser("import-test-user");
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

    const detail = await getLessonDetailForUser(user, result.lessonId!);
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
    const user = await addDemoUser("import-retry-user");
    const course = await createCourseForUser(user, { title: "Level 9", provider: null });
    const other = await createCourseForUser(user, { title: "Level 10", provider: null });
    const first = await importSessionForUser(user, course.id, {
      title: "Session 6",
      words: [{ term: "carry on", meaningAr: "يكمّل", exampleEn: "" }],
      grammar: [],
    });
    const retry = await importSessionForUser(user, course.id, {
      title: "Session 6",
      lessonId: first.lessonId!,
      words: [],
      grammar: [{ title: "Modals", explanationAr: "must = لازم", examples: [] }],
    });
    expect(retry.lessonId).toBe(first.lessonId);
    const detail = await getLessonDetailForUser(user, first.lessonId!);
    expect(detail.words).toHaveLength(1);
    expect(detail.grammar).toHaveLength(1);

    await expect(
      importSessionForUser(user, other.id, {
        title: "x",
        lessonId: first.lessonId!,
        words: [],
        grammar: [{ title: "Modals", explanationAr: "must = لازم", examples: [] }],
      }),
    ).rejects.toThrow();
  });
});

describe("annotatePreview and importForUser (no course)", () => {
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("GEMINI_API_KEY", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("marks words already in review, saves only new ones, and links existing ones into a lesson", async () => {
    const user = await addDemoUser("import-dedup-user");
    const first = await importForUser(user, {
      title: "BBC article",
      destination: { type: "review" },
      words: [
        { term: "worry about", meaningAr: "يقلق من", exampleEn: "" },
        { term: "scar", meaningAr: "ندبة", exampleEn: "" },
      ],
      grammar: [{ title: "First conditional", explanationAr: "If + present, will", examples: [] }],
    });
    expect(first.lessonId).toBeNull();
    expect(first.wordsAdded).toBe(2);
    expect(first.grammarAdded).toBe(1);

    const preview = await annotatePreview(user, {
      isLessonMaterial: true,
      sessionTitle: "Session 7",
      words: [
        { term: "Worry About", meaningAr: "يقلق من", exampleEn: "" },
        // Could be an inflection of "scar", but it's its own word: flagged, not merged.
        { term: "scared", meaningAr: "خايف", exampleEn: "" },
        { term: "carry on", meaningAr: "يكمّل", exampleEn: "" },
      ],
      grammar: [
        { title: "The first conditional (real future)", explanationAr: "…", examples: [] },
        { title: "Second conditional", explanationAr: "…", examples: [] },
      ],
    });
    expect(preview.words.map((w) => [w.term, w.status, w.existingTerm, Boolean(w.existingId)])).toEqual([
      ["Worry About", "saved", undefined, true],
      ["scared", "similar", "scar", false],
      ["carry on", "new", undefined, false],
    ]);
    expect(preview.grammar.map((g) => g.status)).toEqual(["saved", "new"]);

    const course = await createCourseForUser(user, { title: "Level 8", provider: null });
    const result = await importForUser(user, {
      title: "Session 7",
      destination: { type: "course", courseId: course.id },
      words: preview.words,
      grammar: preview.grammar,
    });
    expect(result.linked).toBe(2);
    expect(result.wordsAdded).toBe(2);
    expect(result.grammarAdded).toBe(1);
    const detail = await getLessonDetailForUser(user, result.lessonId!);
    expect(detail.words.map((w) => w.term).sort()).toEqual(["carry on", "scared", "worry about"]);
    expect(detail.grammar.map((g) => g.title).sort()).toEqual(["First conditional", "Second conditional"]);
  });

  it("rechecks grammar at save time and saves an item deleted since the preview as new", async () => {
    const user = await addDemoUser("import-stale-user");
    await importForUser(user, {
      title: "",
      destination: { type: "review" },
      words: [],
      grammar: [{ title: "First conditional", explanationAr: "If + present, will", examples: [] }],
    });
    // A second tab still holds a preview made before that save.
    const stale = await importForUser(user, {
      title: "",
      destination: { type: "review" },
      words: [],
      grammar: [{ title: "The first conditional", explanationAr: "…", examples: [] }],
    });
    expect(stale.grammarAdded).toBe(0);
    expect(stale.skipped).toBe(1);

    const course = await createCourseForUser(user, { title: "Level 9", provider: null });
    const result = await importForUser(user, {
      title: "Session 6",
      destination: { type: "course", courseId: course.id },
      words: [{ term: "make plans", meaningAr: "يخطط", exampleEn: "", status: "saved", existingId: "deleted-word" }],
      grammar: [],
    });
    expect(result.linked).toBe(0);
    expect(result.wordsAdded).toBe(1);
    expect(result.failedWords).toEqual([]);
  });
});
