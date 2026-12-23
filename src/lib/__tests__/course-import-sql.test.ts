// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema";

/**
 * Saves a full lesson against a real Postgres (PGlite in-process). The save used to
 * wait for one AI call per word and hit the host's 60s limit (504) at 24 words.
 */
const holder = vi.hoisted(() => ({
  db: null as unknown,
  queries: 0,
  beforeBatch: null as null | (() => Promise<void>),
  user: null as unknown,
  afterTasks: [] as (() => Promise<unknown>)[],
}));
const ai = vi.hoisted(() => ({ analyze: vi.fn(), classify: vi.fn(), embed: vi.fn(), embedMany: vi.fn() }));

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  return { ...actual, isDemoMode: () => false, getDb: () => holder.db };
});
vi.mock("@/lib/ai/gemini", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/gemini")>()),
  isGeminiConfigured: () => true,
}));
vi.mock("@/lib/ai/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/client")>();
  return {
    ...actual,
    analyzeWordWithAi: ai.analyze,
    classifyCapturedContent: ai.classify,
  };
});
vi.mock("@/lib/ai/embeddings", () => ({ generateEmbedding768: ai.embed, generateEmbeddings768: ai.embedMany }));
vi.mock("@/lib/auth/session", () => ({ resolveRequestUser: async () => holder.user }));
vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return { ...actual, after: (task: () => Promise<unknown>) => void holder.afterTasks.push(task) };
});

type TestDb = ReturnType<typeof drizzle<typeof schema>>;
const testDb = () => holder.db as TestDb;
let pg: PGlite;

beforeAll(async () => {
  pg = new PGlite({ extensions: { vector } });
  await pg.exec("create extension if not exists vector;");
  const db = drizzle({ client: pg, schema, logger: { logQuery: () => void holder.queries++ } });
  // neon-http's batch is one transaction; PGlite's driver has no batch, so run it as one here.
  const batch = async (queries: PromiseLike<unknown>[]) => {
    const hook = holder.beforeBatch;
    holder.beforeBatch = null;
    if (hook) await hook();
    await pg.exec("begin");
    try {
      const results = [];
      for (const query of queries) results.push(await query);
      await pg.exec("commit");
      return results;
    } catch (error) {
      await pg.exec("rollback");
      throw error;
    }
  };
  holder.db = Object.assign(db, { batch });

  const { generateDrizzleJson, generateMigration } = await import("drizzle-kit/api");
  const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema));
  for (const statement of statements) await pg.exec(statement);
}, 60_000);

afterAll(async () => {
  await pg?.close();
});

beforeEach(() => {
  holder.afterTasks = [];
  holder.beforeBatch = null;
  ai.analyze.mockReset().mockImplementation(async ({ word }: { word: string }) => ({
    cached: false,
    data: {
      term: word,
      normalizedLemma: word,
      ipa: "/test/",
      contextMeaningAr: "معنى من الـ AI",
      contextExplanationAr: "شرح",
      allMeanings: [{ partOfSpeech: "noun", meaningAr: "معنى", exampleEn: "An example.", exampleAr: "مثال" }],
      collocations: [],
      cefrLevel: "C1",
    },
  }));
  ai.embed.mockReset().mockResolvedValue(new Array(768).fill(0.1));
  ai.embedMany.mockReset().mockImplementation(async (texts: string[]) => texts.map(() => new Array(768).fill(0.1)));
  ai.classify.mockReset().mockRejectedValue(new Error("the save must not wait for the AI"));
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function newCourse(userId: string) {
  await testDb().insert(schema.users).values({
    id: userId,
    name: "Learner",
    email: `${userId}@example.test`,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const { createCourseForUser } = await import("@/lib/courses/store");
  return createCourseForUser(userId, { title: "Business English", provider: null });
}

const lessonWords = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    term: `stand-up phrase ${i}`,
    meaningAr: `معنى ${i}`,
    exampleEn: `We used phrase ${i} in the stand-up.`,
    ipa: `/fɹeɪz ${i}/`,
    cefrLevel: "C1" as const,
    status: "new" as const,
  }));
const rule = (title: string) => ({ title, explanationAr: "شرح القاعدة", examples: ["I finished it."] });

const wordsOf = (userId: string) =>
  testDb().select().from(schema.vocabItems).where(eq(schema.vocabItems.userId, userId));

const cardsOf = (userId: string) =>
  testDb().select().from(schema.fsrsCards).where(eq(schema.fsrsCards.userId, userId));

describe("saving an imported lesson", () => {
  it("saves what the preview showed without any AI call, then indexes it for search in one call", async () => {
    const course = await newCourse("import-24");
    holder.user = { id: "import-24" };
    holder.queries = 0;
    const { POST } = await import("@/app/api/import/route");

    const response = await POST(
      new Request("http://localhost/api/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: "Stand-ups",
          destination: { type: "course", courseId: course.id },
          words: lessonWords(24),
          grammar: [rule("Past simple in stand-ups"), rule("Polite requests")],
        }),
      }),
    );

    expect(response.status).toBe(201);
    const { result } = await response.json();
    expect(result).toMatchObject({ wordsAdded: 24, grammarAdded: 2, failedWords: [], failedGrammar: [] });
    expect(ai.analyze).not.toHaveBeenCalled();
    expect(ai.classify).not.toHaveBeenCalled();
    expect(ai.embed).not.toHaveBeenCalled();
    expect(ai.embedMany).not.toHaveBeenCalled();
    // Must not grow with the number of words.
    expect(holder.queries).toBeLessThan(45);

    const { getLessonDetailForUser } = await import("@/lib/courses/store");
    const lesson = await getLessonDetailForUser("import-24", result.lessonId);
    expect(lesson.words).toHaveLength(24);
    expect(lesson.grammar).toHaveLength(2);
    expect(lesson.lesson.dueCount).toBe(26);

    expect(holder.afterTasks).toHaveLength(1);
    await holder.afterTasks[0]!();
    expect(ai.embedMany).toHaveBeenCalledTimes(1);
    expect(ai.analyze).not.toHaveBeenCalled();
    const saved = await wordsOf("import-24");
    expect(saved.every((row) => row.cefrLevel === "C1" && row.embedding)).toBe(true);
    const rules = await testDb().select().from(schema.grammarNotes).where(eq(schema.grammarNotes.userId, "import-24"));
    expect(rules.every((row) => row.embedding)).toBe(true);
    expect(saved.find((row) => row.term === "stand-up phrase 3")).toMatchObject({
      primaryMeaningAr: "معنى 3",
      ipa: "/fɹeɪz 3/",
      sourceContexts: [{ sentence: "We used phrase 3 in the stand-up." }],
    });
  });

  it("keeps the lesson when indexing for search fails", async () => {
    const course = await newCourse("import-no-index");
    const { importForUser } = await import("@/lib/courses/import");
    const { indexImportedItems } = await import("@/lib/capture/bulk-capture");
    ai.embedMany.mockResolvedValue(null);
    let ids = { vocabIds: [] as string[], grammarIds: [] as string[] };
    await importForUser(
      "import-no-index",
      { title: "L1", destination: { type: "course", courseId: course.id }, words: lessonWords(2), grammar: [rule("Modals")] },
      { onSaved: (saved) => (ids = saved) },
    );
    await indexImportedItems("import-no-index", ids);
    expect(ids).toMatchObject({ vocabIds: { length: 2 }, grammarIds: { length: 1 } });
    expect(await wordsOf("import-no-index")).toHaveLength(2);

    // The next import picks up what the failed run left behind.
    ai.embedMany.mockImplementation(async (texts: string[]) => texts.map(() => new Array(768).fill(0.1)));
    await indexImportedItems("import-no-index", { vocabIds: [], grammarIds: [] });
    expect((await wordsOf("import-no-index")).every((row) => row.embedding)).toBe(true);
  });

  it("fills in pasted words, keeps one whose details fail, and stops when the time budget is over", async () => {
    const course = await newCourse("import-ai-down");
    const { addWordsToLessonForUser, createLessonForUser } = await import("@/lib/courses/store");
    const { enrichSavedWords } = await import("@/lib/capture/bulk-capture");
    const lesson = await createLessonForUser("import-ai-down", course.id, "L1");
    let ids: string[] = [];
    await addWordsToLessonForUser(
      "import-ai-down",
      lesson.id,
      lessonWords(3).map(({ term, meaningAr }) => ({ term, meaning: meaningAr })),
      { onSavedWithoutDetails: (saved) => (ids = saved) },
    );
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    ai.analyze.mockRejectedValueOnce(new Error("timeout"));

    expect(await enrichSavedWords("import-ai-down", ids, Date.now())).toEqual({ enriched: 0, skipped: 3 });
    expect(await enrichSavedWords("import-ai-down", ids, Date.now() + 60_000)).toEqual({ enriched: 2, skipped: 1 });
    expect(await wordsOf("import-ai-down")).toHaveLength(3);
  });

  it("keeps an explanation the learner wrote before or while the details were being filled in", async () => {
    const userId = "import-own-text";
    const course = await newCourse(userId);
    const { addWordsToLessonForUser, createLessonForUser } = await import("@/lib/courses/store");
    const { enrichSavedWords } = await import("@/lib/capture/bulk-capture");
    const { updateVocabForUser } = await import("@/lib/capture/update-vocab");
    const lesson = await createLessonForUser(userId, course.id, "L1");
    let ids: string[] = [];
    await addWordsToLessonForUser(
      userId,
      lesson.id,
      [
        { term: "written before", meaning: "قبل" },
        { term: "written during", meaning: "أثناء" },
      ],
      { onSavedWithoutDetails: (saved) => (ids = saved) },
    );
    await updateVocabForUser(userId, { term: "written before" }, { nuanceAr: "شرحي أنا" });
    const answer = ai.analyze.getMockImplementation();
    ai.analyze.mockImplementation(async (...args) => {
      await updateVocabForUser(userId, { term: "written during" }, { nuanceAr: "شرحي أنا" });
      return answer?.(...args);
    });

    expect(await enrichSavedWords(userId, ids, Date.now() + 60_000)).toEqual({ enriched: 2, skipped: 0 });

    const saved = (await wordsOf(userId)).filter((word) => ids.includes(word.id));
    expect(saved.map((word) => word.nuanceAr)).toEqual(["شرحي أنا", "شرحي أنا"]);
    // Both still get the rest of their details.
    expect(saved.every((word) => word.ipa && word.allMeanings.length > 0)).toBe(true);
  });

  it("does not duplicate a word another tab saved between the read and the write", async () => {
    const course = await newCourse("import-race");
    const { addWordsForUser, createLessonForUser, getLessonDetailForUser } = await import("@/lib/courses/store");
    const lesson = await createLessonForUser("import-race", course.id, "L1");
    holder.beforeBatch = async () => {
      await testDb().insert(schema.vocabItems).values({
        id: "race-word",
        userId: "import-race",
        term: "Bottleneck",
        normalizedLemma: "bottleneck",
        primaryMeaningAr: "عنق الزجاجة",
      });
    };

    const result = await addWordsForUser("import-race", lesson.id, [
      { term: "bottleneck", meaning: "اختناق" },
      { term: "deep dive", meaning: "تحليل بالتفصيل" },
    ]);

    expect(result).toMatchObject({ added: 1, alreadySaved: 1, failed: [] });
    expect(await wordsOf("import-race")).toHaveLength(2);
    const detail = await getLessonDetailForUser("import-race", lesson.id);
    expect(detail.words.map((word) => word.term).sort()).toEqual(["Bottleneck", "deep dive"]);
    expect(detail.lesson.dueCount).toBe(2);
  });

  it("reports every word as failed, and writes none, when the save fails", async () => {
    const course = await newCourse("import-fail");
    const { importForUser } = await import("@/lib/courses/import");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const db = holder.db as { batch: unknown };
    const original = db.batch;
    const { createLessonForUser } = await import("@/lib/courses/store");
    const lesson = await createLessonForUser("import-fail", course.id, "L1");
    const failingBatch = vi.fn().mockRejectedValue(new Error("connection lost"));
    db.batch = failingBatch;
    try {
      const result = await importForUser("import-fail", {
        title: "L1",
        destination: { type: "course", courseId: course.id, lessonId: lesson.id },
        words: lessonWords(2),
        grammar: [],
      });
      expect(result.wordsAdded).toBe(0);
      // The batch may have landed before the connection dropped, so it isn't sent again.
      expect(failingBatch).toHaveBeenCalledTimes(1);
      expect(result.failedWords.map((word) => word.term)).toEqual(["stand-up phrase 0", "stand-up phrase 1"]);
      expect(await wordsOf("import-fail")).toHaveLength(0);
    } finally {
      db.batch = original;
    }
  });

  it("rolls back words and cards when a later statement in the save fails", async () => {
    await newCourse("import-rollback");
    const { saveWordsWithMeaning } = await import("@/lib/capture/bulk-capture");
    const words = lessonWords(2).map(({ term, meaningAr }) => ({ term, meaning: meaningAr }));

    // The lesson links are written last and point to a lesson that doesn't exist.
    await expect(
      saveWordsWithMeaning({ userId: "import-rollback", lessonId: "missing", words, sourceType: "course", tags: [] }),
    ).rejects.toThrow();

    expect(await wordsOf("import-rollback")).toHaveLength(0);
    expect(await cardsOf("import-rollback")).toHaveLength(0);
    expect(
      await testDb().select().from(schema.lessonItems).where(eq(schema.lessonItems.userId, "import-rollback")),
    ).toHaveLength(0);
  });

  it("keeps the new due date and count when another tab reviews and looks up the word mid-save", async () => {
    await newCourse("import-review-race");
    const { saveWordsWithMeaning } = await import("@/lib/capture/bulk-capture");
    const input = {
      userId: "import-review-race",
      words: [{ term: "bottleneck", meaning: "اختناق" }],
      sourceType: "course",
      tags: [],
    };
    await saveWordsWithMeaning(input);
    const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);
    await testDb().update(schema.fsrsCards).set({ due: inDays(5) }).where(eq(schema.fsrsCards.userId, input.userId));
    const reviewedDue = inDays(30);
    holder.beforeBatch = async () => {
      await testDb()
        .update(schema.fsrsCards)
        .set({ due: reviewedDue, reps: 1 })
        .where(eq(schema.fsrsCards.userId, input.userId));
      await testDb()
        .update(schema.vocabItems)
        .set({ lookupStruggleCount: 1 })
        .where(eq(schema.vocabItems.userId, input.userId));
    };

    await saveWordsWithMeaning(input);

    expect((await cardsOf(input.userId))[0]!.due.getTime()).toBe(reviewedDue.getTime());
    expect((await wordsOf(input.userId))[0]!.lookupStruggleCount).toBe(2);
  });

  it("still asks the AI for pasted words that have no meaning", async () => {
    const course = await newCourse("paste-mixed");
    ai.classify.mockImplementation(async ({ text }: { text: string }) => ({
      term: text,
      primaryMeaningAr: "معنى من الـ AI",
      sourceType: "course",
    }));
    const { addWordsToLessonForUser, createLessonForUser } = await import("@/lib/courses/store");
    const lesson = await createLessonForUser("paste-mixed", course.id, "L1");

    const result = await addWordsToLessonForUser("paste-mixed", lesson.id, [
      { term: "wrap up", meaning: "يخلّص" },
      { term: "heads-up" },
    ]);

    expect(result).toMatchObject({ added: 2, failed: [] });
    expect(ai.classify).toHaveBeenCalledTimes(1);
  });
});
