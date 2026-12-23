import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { generateForTask } = vi.hoisted(() => ({ generateForTask: vi.fn() }));
vi.mock("@/lib/ai/generate", () => ({ generateForTask }));
vi.mock("@/lib/ai/embeddings", () => ({ generateEmbedding768: async () => null }));
// A learner with Gemini configured, on the local demo database.
vi.mock("@/lib/ai/key", () => ({ geminiApiKey: () => "test-key" }));

import { GET } from "@/app/api/cron/pending-words/route";
import { captureAndSchedule } from "@/lib/capture/capture-service";
import { fillPendingExplanations } from "@/lib/capture/pending-explanations";
import { getDb, rowToVocabDto, schema } from "@/lib/db";
import { DEMO_USER_ID } from "@/lib/demo/seed-data";

const { vocabItems, fsrsCards } = schema;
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
