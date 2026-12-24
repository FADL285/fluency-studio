import { and, eq, inArray, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { generateForTask } = vi.hoisted(() => ({ generateForTask: vi.fn() }));
vi.mock("@/lib/ai/generate", () => ({ generateForTask }));
vi.mock("@/lib/ai/embeddings", () => ({ generateEmbedding768: async () => null }));
// A learner with Gemini configured, on the local demo database.
vi.mock("@/lib/ai/key", () => ({ geminiApiKey: () => "test-key" }));

import { GET } from "@/app/api/cron/pending-words/route";
import { captureAndSchedule } from "@/lib/capture/capture-service";
import { joinWords } from "@/lib/capture/join-words";
import { fillPendingExplanations } from "@/lib/capture/pending-explanations";
import { getDb, rowToVocabDto, schema } from "@/lib/db";
import { DEMO_USER_ID } from "@/lib/demo/seed-data";

const { vocabItems, fsrsCards, reviewLogs, lessonItems, courses, courseLessons } = schema;
const soon = () => Date.now() + 60_000;

const answer = {
  term: "throat",
  ipa: "/θroʊt/",
  contextMeaningAr: "الزور",
  contextExplanationAr: "زورها بيوجعها، فمحتاجة دوا.",
  cefrLevel: "A2",
  allMeanings: [
    { partOfSpeech: "noun", meaningAr: "الزور", exampleEn: "I have a sore throat.", exampleAr: "زوري واجعني." },
  ],
  collocations: [],
};
const aiAnswers = () => generateForTask.mockResolvedValue({ text: JSON.stringify(answer) });
const aiIsDown = () => generateForTask.mockRejectedValue(new Error("429 RESOURCE_EXHAUSTED"));

/** What production held for a word saved while the AI was down, before this fix. */
const legacy = {
  userId: DEMO_USER_ID,
  ipa: "/throat/",
  primaryMeaningAr: 'تعبير إنجليزي مهم في السياق ده ("throat")',
  nuanceAr: "ضيف GEMINI_API_KEY لو حابب تحليل AI مباشر لأي كلمة جديدة، أو احفظه في خزنتك لمراجعته بالـ FSRS.",
  allMeanings: [{ partOfSpeech: "word", meaningAr: 'الاستخدام الأساسي لـ "throat" حسب سياق الجملة', exampleEn: "Her throat hurts." }],
  examples: [{ sentenceEn: "Her throat hurts.", meaningAr: "مثال مباشر من السياق اللي ظهرت فيه الكلمة.", contextTag: "everyday" as const }],
  sourceType: "manual",
};

async function insertLegacy(id: string, values: Partial<typeof vocabItems.$inferInsert> = {}) {
  await getDb()
    .insert(vocabItems)
    .values({ ...legacy, id, term: "throat", normalizedLemma: id, ...values });
}

async function read(id: string) {
  const [row] = await getDb().select().from(vocabItems).where(eq(vocabItems.id, id));
  return row;
}

beforeEach(async () => {
  generateForTask.mockReset();
  vi.stubEnv("DATABASE_URL", "");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await getDb().delete(vocabItems).where(eq(vocabItems.sourceType, "manual"));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("saving a word while the AI is down", () => {
  it("saves it as waiting, with no made-up text, then explains it without touching its schedule", async () => {
    aiIsDown();
    const { item, card } = await captureAndSchedule({
      userId: DEMO_USER_ID,
      text: "throat",
      contextSentence: "Her throat hurts, so she needs medicine.",
    });
    expect(item).toMatchObject({ primaryMeaningAr: "", nuanceAr: null, ipa: null, cefrLevel: null, examples: [], allMeanings: [] });
    expect(item.sourceContexts[0].sentence).toBe("Her throat hurts, so she needs medicine.");
    const [cardBefore] = await getDb().select().from(fsrsCards).where(eq(fsrsCards.id, card.id));

    aiAnswers();
    expect(await fillPendingExplanations(soon())).toEqual({ pending: 1, filled: 1, failed: 0 });
    expect(await read(item.id)).toMatchObject({
      primaryMeaningAr: "الزور",
      nuanceAr: "زورها بيوجعها، فمحتاجة دوا.",
      ipa: "/θroʊt/",
      cefrLevel: "A2",
      examples: [{ sentenceEn: "I have a sore throat.", meaningAr: "زوري واجعني." }],
    });
    const [cardAfter] = await getDb().select().from(fsrsCards).where(eq(fsrsCards.id, card.id));
    expect(cardAfter).toEqual(cardBefore);
    expect(await fillPendingExplanations(soon())).toMatchObject({ pending: 0 });
  });

  it("fills the word at once when the learner saves it again and the AI answers", async () => {
    aiIsDown();
    const first = await captureAndSchedule({ userId: DEMO_USER_ID, text: "throat", contextSentence: "A sore throat today." });
    aiAnswers();
    await captureAndSchedule({ userId: DEMO_USER_ID, text: "throat", contextSentence: "My throat is dry." });
    expect(await read(first.item.id)).toMatchObject({ primaryMeaningAr: "الزور", ipa: "/θroʊt/", cefrLevel: "A2" });
  });
});

describe("an inflected word saved while the AI is down", () => {
  const userId = DEMO_USER_ID;
  const say = (text: string, contextSentence: string) => captureAndSchedule({ userId, text, contextSentence });
  const aiNames = (term: string) =>
    generateForTask.mockResolvedValue({ text: JSON.stringify({ ...answer, term, contextMeaningAr: "يفكر كويس" }) });
  const words = (...lemmas: string[]) =>
    getDb().select().from(vocabItems).where(and(eq(vocabItems.userId, userId), inArray(vocabItems.normalizedLemma, lemmas)));
  const cardsOf = (id: string) => getDb().select().from(fsrsCards).where(eq(fsrsCards.itemId, id));
  beforeEach(async () => {
    await getDb().delete(schema.aiCache);
    await getDb().delete(fsrsCards);
  });

  /** Marks a word's card as reviewed `reps` times, with one logged review. */
  async function reviewed(itemId: string, reps: number, due: string) {
    const [card] = await cardsOf(itemId);
    await getDb().update(fsrsCards).set({ reps, stability: reps, due: new Date(due) }).where(eq(fsrsCards.id, card.id));
    await getDb().insert(reviewLogs).values({
      id: `log-${itemId}`, cardId: card.id, userId, rating: 3, state: 2, due: new Date(due), stability: reps, difficulty: 5,
    });
  }

  it("takes its dictionary form once the AI explains it", async () => {
    aiIsDown();
    const { item } = await say("mulled over", "She mulled over the offer.");
    aiNames("mull over");
    expect(await fillPendingExplanations(soon())).toMatchObject({ filled: 1, failed: 0 });
    expect(await read(item.id)).toMatchObject({ term: "mull over", normalizedLemma: "mull over", primaryMeaningAr: "يفكر كويس" });
    expect(await say("mull over", "I need to mull over it.")).toMatchObject({ status: "deduplicated", item: { id: item.id } });
  });

  it("takes it as well when the learner saves the word again", async () => {
    aiIsDown();
    const { item } = await say("went over", "We went over the plan.");
    aiNames("go over");
    await say("went over", "They went over it twice.");
    expect(await read(item.id)).toMatchObject({ term: "go over", normalizedLemma: "go over" });
  });

  it("joins the word already saved under its dictionary form, with its contexts, lessons and reviews", async () => {
    aiIsDown();
    const early = await say("mulled over", "She mulled over the offer.");
    await reviewed(early.item.id, 4, "2030-01-01");
    const mine = { sentenceEn: "Mull it over.", meaningAr: "فكّر فيها", contextTag: "everyday" as const };
    await getDb().update(vocabItems).set({ mnemonicAr: "مول", examples: [mine] }).where(eq(vocabItems.id, early.item.id));
    aiNames("mull over");
    const { item, status } = await say("mull over", "I need to mull over it.");
    expect(status).toBe("created");
    const lesson = (id: string, lessonId: string, itemId: string) => ({ id, lessonId, userId, itemType: "vocab" as const, itemId });
    await getDb().insert(courses).values({ id: "c-merge", userId, title: "Course" });
    await getDb().insert(courseLessons).values(
      ["l1", "l2"].map((id) => ({ id, courseId: "c-merge", userId, title: id })),
    );
    await getDb().insert(lessonItems).values([
      lesson("li1", "l1", early.item.id), lesson("li2", "l2", early.item.id), lesson("li3", "l2", item.id),
    ]);

    expect(await fillPendingExplanations(soon())).toEqual({ pending: 1, filled: 1, failed: 0 });

    const saved = await words("mulled over", "mull over");
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ id: item.id, primaryMeaningAr: "يفكر كويس", lookupStruggleCount: 1, mnemonicAr: "مول" });
    expect(saved[0].examples).toContainEqual(mine);
    expect(saved[0].sourceContexts.map(({ sentence }) => sentence).sort()).toEqual([
      "I need to mull over it.", "She mulled over the offer.",
    ]);
    // The schedule with more reviews behind it stays, pulled closer as for any word saved again.
    const [card, ...others] = await cardsOf(item.id);
    expect(others).toEqual([]);
    expect(card).toMatchObject({ id: early.card.id, reps: 4 });
    expect(card.due.getTime()).toBeLessThan(new Date("2030-01-01").getTime());
    expect(await cardsOf(early.item.id)).toEqual([]);
    const links = await getDb().select().from(lessonItems).where(inArray(lessonItems.lessonId, ["l1", "l2"]));
    expect(links.map(({ lessonId, itemId }) => [lessonId, itemId]).sort()).toEqual([["l1", item.id], ["l2", item.id]]);
  });

  it("keeps every logged review when the other card has more behind it", async () => {
    aiNames("mull over");
    const { item, card } = await say("mull over", "I need to mull over it.");
    await reviewed(item.id, 6, "2030-01-01");
    aiIsDown();
    const late = await say("mulled over", "She mulled over the offer.");
    await reviewed(late.item.id, 1, "2029-01-01");
    aiNames("mull over");
    expect(await fillPendingExplanations(soon())).toMatchObject({ filled: 1 });
    expect(await cardsOf(item.id)).toMatchObject([{ id: card.id, reps: 6 }]);
    const logs = await getDb().select().from(reviewLogs).where(eq(reviewLogs.cardId, card.id));
    expect(logs.map(({ id }) => id).sort()).toEqual([`log-${item.id}`, `log-${late.item.id}`].sort());
  });

  it("explains the joined word when both forms were waiting", async () => {
    aiIsDown();
    await say("mulled over", "She mulled over the offer.");
    const { item } = await say("mull over", "I need to mull over it.");
    aiNames("mull over");
    expect(await fillPendingExplanations(soon())).toMatchObject({ pending: 2, failed: 0 });
    const saved = await words("mulled over", "mull over");
    expect(saved).toMatchObject([{ id: item.id, primaryMeaningAr: "يفكر كويس", ipa: "/θroʊt/" }]);
    expect(saved[0].sourceContexts).toHaveLength(2);
  });

  it.each(["edited", "explained", "reviewed"])("changes nothing when either word is %s after it was read", async (change) => {
    aiNames("mull over");
    const { item } = await say("mull over", "I need to mull over it.");
    aiIsDown();
    const late = await say("mulled over", "She mulled over the offer.");
    const everything = async () => [
      await words("mulled over", "mull over"),
      await getDb().select().from(fsrsCards).orderBy(fsrsCards.id),
    ];
    for (const id of [item.id, late.item.id]) {
      const read = async (wordId: string) => {
        const [word] = await getDb()
          .select({ row: vocabItems, readVersion: sql<string>`${vocabItems.updatedAt}::text` })
          .from(vocabItems)
          .where(eq(vocabItems.id, wordId));
        return word;
      };
      const [inflected, word] = [await read(late.item.id), await read(item.id)];
      let changed: unknown;
      // Between joinWords reading the cards and writing.
      const batch = getDb().batch.bind(getDb());
      vi.spyOn(getDb(), "batch").mockImplementationOnce((async (queries: Parameters<typeof batch>[0]) => {
        if (change === "edited") {
          await getDb().update(vocabItems).set({ updatedAt: new Date(`2031-01-0${id === item.id ? 1 : 2}`) }).where(eq(vocabItems.id, id));
        } else if (change === "explained") {
          await getDb().update(vocabItems).set({ primaryMeaningAr: `شرح ${id}` }).where(eq(vocabItems.id, id));
        } else {
          await getDb().update(fsrsCards).set({ reps: 1 }).where(eq(fsrsCards.itemId, id));
        }
        changed = await everything();
        return batch(queries);
      }) as never);
      expect(await joinWords(inflected, word, {})).toBe(false);
      expect(await everything()).toEqual(changed);
    }
  });

  it("stays apart when both words have details of their own", async () => {
    aiNames("mull over");
    const { item } = await say("mull over", "I need to mull over it.");
    aiIsDown();
    const late = await say("mulled over", "She mulled over the offer.");
    await getDb().update(vocabItems).set({ nuanceAr: "ملاحظتي" }).where(eq(vocabItems.id, late.item.id));
    aiNames("mull over");
    expect(await fillPendingExplanations(soon())).toMatchObject({ filled: 1, failed: 0 });
    const saved = await words("mulled over", "mull over");
    expect(saved).toHaveLength(2);
    expect(saved.find(({ id }) => id === late.item.id)).toMatchObject({
      term: "mulled over",
      nuanceAr: "ملاحظتي",
      primaryMeaningAr: "يفكر كويس",
    });
    expect(saved.find(({ id }) => id === item.id)).toMatchObject({ term: "mull over" });
  });

  it("stays apart when the learner wrote its explanation while the AI was thinking", async () => {
    aiNames("mull over");
    await say("mull over", "I need to mull over it.");
    aiIsDown();
    const { item } = await say("mulled over", "She mulled over the offer.");
    generateForTask.mockImplementation(async () => {
      await getDb().update(vocabItems).set({ primaryMeaningAr: "معنايا", updatedAt: new Date("2031-01-01") }).where(eq(vocabItems.id, item.id));
      return { text: JSON.stringify({ ...answer, term: "mull over" }) };
    });
    expect(await fillPendingExplanations(soon())).toMatchObject({ filled: 0, failed: 0 });
    expect(await read(item.id)).toMatchObject({ term: "mulled over", primaryMeaningAr: "معنايا" });
    expect(await cardsOf(item.id)).toHaveLength(1);
  });
});

describe("words saved with the old filler text", () => {
  it("never shows the filler", async () => {
    await insertLegacy("legacy-1");
    expect(rowToVocabDto(await read("legacy-1"))).toMatchObject({
      primaryMeaningAr: "", nuanceAr: null, ipa: null, allMeanings: [], examples: [],
    });
  });

  it("replaces the filler but keeps the learner's own meaning and level", async () => {
    await insertLegacy("legacy-1", { cefrLevel: "B2" });
    await insertLegacy("legacy-2", { primaryMeaningAr: "حنجرة", cefrLevel: "B2" });
    aiAnswers();
    expect(await fillPendingExplanations(soon())).toMatchObject({ pending: 2, filled: 2 });
    expect(await read("legacy-1")).toMatchObject({ primaryMeaningAr: "الزور", cefrLevel: "A2" });
    expect(await read("legacy-2")).toMatchObject({ primaryMeaningAr: "حنجرة", cefrLevel: "B2", nuanceAr: "زورها بيوجعها، فمحتاجة دوا." });
  });

  it("keeps details the learner saved with a word that has no meaning yet", async () => {
    const mine = {
      nuanceAr: "بتاعتي: خلصت طلبات الـ AI دي رسالة، مش شرح.",
      ipa: "/mine/",
      cefrLevel: "C1" as const,
      allMeanings: [{ partOfSpeech: "noun", meaningAr: "معنايا", exampleEn: "Mine." }],
    };
    await insertLegacy("partial", { ...mine, primaryMeaningAr: "", examples: [] });
    aiAnswers();
    expect(await fillPendingExplanations(soon())).toMatchObject({ filled: 1 });
    expect(await read("partial")).toMatchObject({ ...mine, primaryMeaningAr: "الزور" });
  });

  it("leaves saved links alone: they have no word to explain", async () => {
    await insertLegacy("link", { term: "Note from youtube.com", primaryMeaningAr: 'تعبير محفوظ للمراجعة: "Note from youtube.com"' });
    expect(await fillPendingExplanations(soon())).toMatchObject({ pending: 0 });
    expect(rowToVocabDto(await read("link")).primaryMeaningAr).toContain("Note from youtube.com");
  });
});

describe("the hourly job", () => {
  it.each([
    ["meaning", { primaryMeaningAr: "كتبتها بنفسي" }],
    ["examples", { examples: [{ sentenceEn: "My own throat.", meaningAr: "مثالي أنا", contextTag: "everyday" as const }] }],
  ])("doesn't overwrite a word whose %s the learner edits while the AI is thinking", async (field, edit) => {
    // Its own sentence, so the answer doesn't come from ai_cache.
    await insertLegacy("legacy-1", {
      sourceContexts: [{ sentence: `An edited throat, ${field}.`, sourceType: "manual", capturedAt: "" }],
    });
    generateForTask.mockImplementation(async () => {
      await getDb().update(vocabItems).set({ ...edit, updatedAt: new Date(Date.now() + 1000) }).where(eq(vocabItems.id, "legacy-1"));
      return { text: JSON.stringify(answer) };
    });
    expect(await fillPendingExplanations(soon())).toMatchObject({ pending: 1, filled: 0, failed: 0 });
    expect(await read("legacy-1")).toMatchObject(edit);
  });

  it("stops after two failures in a row instead of spending the day's requests", async () => {
    for (const n of [1, 2, 3, 4]) await insertLegacy(`legacy-${n}`, { term: `unheard${n}` });
    generateForTask.mockRejectedValue(new Error("bad request"));
    expect(await fillPendingExplanations(soon())).toEqual({ pending: 4, filled: 0, failed: 2 });
    expect(generateForTask).toHaveBeenCalledTimes(2);
  });

  it("asks the second model when the first mixes another script into the Arabic", async () => {
    await insertLegacy("legacy-1", {
      sourceContexts: [{ sentence: "A garbled throat.", sourceType: "manual", capturedAt: "" }],
    });
    generateForTask
      .mockResolvedValueOnce({ text: JSON.stringify({ ...answer, contextExplanationAr: "بتت用 للزور" }) })
      .mockResolvedValueOnce({ text: JSON.stringify(answer) });
    expect(await fillPendingExplanations(soon())).toMatchObject({ filled: 1, failed: 0 });
    expect(await read("legacy-1")).toMatchObject({ nuanceAr: answer.contextExplanationAr });
  });

  it("leaves the word waiting when both models answer with another script", async () => {
    await insertLegacy("legacy-1", {
      sourceContexts: [{ sentence: "A twice garbled throat.", sourceType: "manual", capturedAt: "" }],
    });
    generateForTask.mockResolvedValue({ text: JSON.stringify({ ...answer, contextMeaningAr: "الشكआउट" }) });
    expect(await fillPendingExplanations(soon())).toMatchObject({ filled: 0, failed: 1 });
    expect((await read("legacy-1")).primaryMeaningAr).toBe(legacy.primaryMeaningAr);
  });

  it("allows only the foreign letters that the learner's sentence has, and keeps going after a garbled answer", async () => {
    const context = (sentence: string) => ({ sourceContexts: [{ sentence, sourceType: "manual", capturedAt: "" }] });
    for (const n of [1, 2, 3]) await insertLegacy(`legacy-${n}`, context(`Ж hurts her throat ${n}.`));
    generateForTask.mockResolvedValue({ text: JSON.stringify({ ...answer, contextExplanationAr: "حرف Ж بتت用" }) });
    expect(await fillPendingExplanations(soon())).toEqual({ pending: 3, filled: 0, failed: 3 });

    generateForTask.mockResolvedValue({ text: JSON.stringify({ ...answer, contextExplanationAr: "حرف Ж روسي" }) });
    expect(await fillPendingExplanations(soon())).toEqual({ pending: 3, filled: 3, failed: 0 });
  });

  it("corrects the guessed type of a phrase once its meanings are known", async () => {
    await insertLegacy("legacy-1", { term: "scope creep", type: "phrase" });
    await insertLegacy("legacy-2", { term: "bite the bullet", type: "phrase" });
    generateForTask.mockImplementation(async (_ai, _user, _task, { contents }) => ({
      text: JSON.stringify({
        ...answer,
        term: contents.includes("bullet") ? "bite the bullet" : "scope creep",
        allMeanings: [{ ...answer.allMeanings[0], partOfSpeech: contents.includes("bullet") ? "idiom" : "noun" }],
      }),
    }));
    expect(await fillPendingExplanations(soon())).toMatchObject({ filled: 2 });
    expect((await read("legacy-1")).type).toBe("phrase");
    expect((await read("legacy-2")).type).toBe("idiom");
  });

  it("only runs for the scheduler", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    const call = (token: string) =>
      GET(new Request("http://localhost/api/cron/pending-words", { headers: { authorization: `Bearer ${token}` } }));
    expect((await call("wrong")).status).toBe(401);
    expect((await call("s3cret")).status).toBe(200);
  });
});
