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
const ai = vi.hoisted(() => ({ analyze: vi.fn(), classify: vi.fn() }));

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  return { ...actual, isDatabaseConfigured: () => true, getDb: () => holder.db };
});
vi.mock("@/lib/ai/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/client")>();
  return {
    ...actual,
    isGeminiConfigured: () => true,
    analyzeWordWithAi: ai.analyze,
    classifyCapturedContent: ai.classify,
  };
});
vi.mock("@/lib/ai/embeddings", () => ({ generateEmbedding768: async () => new Array(768).fill(0.1) }));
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
  const { createCourseForUser } = await import("@/features/courses/store");
  return createCourseForUser(userId, { title: "Business English", provider: null });
}

const lessonWords = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    term: `stand-up phrase ${i}`,
    meaningAr: `معنى ${i}`,
    exampleEn: `We used phrase ${i} in the stand-up.`,
    status: "new" as const,
  }));
const rule = (title: string) => ({ title, explanationAr: "شرح القاعدة", examples: ["I finished it."] });

const wordsOf = (userId: string) =>
  testDb().select().from(schema.vocabItems).where(eq(schema.vocabItems.userId, userId));

describe("saving an imported lesson", () => {
  it("saves 24 words and 2 rules before any AI call, then fills in the details", async () => {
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
    // Must not grow with the number of words.
    expect(holder.queries).toBeLessThan(45);

    const { getLessonDetailForUser } = await import("@/features/courses/store");
    const lesson = await getLessonDetailForUser("import-24", result.lessonId);
    expect(lesson.words).toHaveLength(24);
    expect(lesson.grammar).toHaveLength(2);
    expect(lesson.lesson.dueCount).toBe(26);

    expect(holder.afterTasks).toHaveLength(1);
    await holder.afterTasks[0]!();
    const saved = await wordsOf("import-24");
    expect(saved.every((row) => row.ipa === "/test/" && row.cefrLevel === "C1" && row.embedding)).toBe(true);
    // The lesson's own meaning wins over the AI's.
    expect(saved.find((row) => row.term === "stand-up phrase 3")?.primaryMeaningAr).toBe("معنى 3");
  });

  it("keeps a word whose details fail, and stops when the time budget is over", async () => {
    const course = await newCourse("import-ai-down");
    const { importForUser } = await import("@/features/courses/import");
    const { enrichSavedWords } = await import("@/features/capture/bulk-capture");
    let ids: string[] = [];
    await importForUser(
      "import-ai-down",
      { title: "L1", destination: { type: "course", courseId: course.id }, words: lessonWords(3), grammar: [] },
      { onSavedWithoutDetails: (saved) => (ids = saved) },
    );
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    ai.analyze.mockRejectedValueOnce(new Error("timeout"));

    expect(await enrichSavedWords("import-ai-down", ids, 0)).toEqual({ enriched: 0, skipped: 3 });
    expect(await enrichSavedWords("import-ai-down", ids, 60_000)).toEqual({ enriched: 2, skipped: 1 });
    expect(await wordsOf("import-ai-down")).toHaveLength(3);
  });

  it("does not duplicate a word another tab saved between the read and the write", async () => {
    const course = await newCourse("import-race");
    const { addWordsForUser, createLessonForUser, getLessonDetailForUser } = await import("@/features/courses/store");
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
    const { importForUser } = await import("@/features/courses/import");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const db = holder.db as { batch: unknown };
    const original = db.batch;
    const { createLessonForUser } = await import("@/features/courses/store");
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

  it("still asks the AI for pasted words that have no meaning", async () => {
    const course = await newCourse("paste-mixed");
    ai.classify.mockImplementation(async ({ text }: { text: string }) => ({
      term: text,
      primaryMeaningAr: "معنى من الـ AI",
      sourceType: "course",
    }));
    const { addWordsToLessonForUser, createLessonForUser } = await import("@/features/courses/store");
    const lesson = await createLessonForUser("paste-mixed", course.id, "L1");

    const result = await addWordsToLessonForUser("paste-mixed", lesson.id, [
      { term: "wrap up", meaning: "يخلّص" },
      { term: "heads-up" },
    ]);

    expect(result).toMatchObject({ added: 2, failed: [] });
    expect(ai.classify).toHaveBeenCalledTimes(1);
  });
});
