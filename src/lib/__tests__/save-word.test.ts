import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({
  generateForTask: vi.fn(),
  embed: vi.fn(),
  beforeBoost: null as null | ((cardId: string) => Promise<void>),
}));
vi.mock("@/lib/ai/generate", () => ({ generateForTask: holder.generateForTask }));
vi.mock("@/lib/ai/key", () => ({ geminiApiKey: () => "test-key" }));
vi.mock("@/lib/ai/embeddings", () => ({
  generateEmbedding768: holder.embed,
  generateEmbeddings768: async () => null,
}));
vi.mock("@/lib/fsrs/scheduler", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/fsrs/scheduler")>();
  return {
    ...actual,
    // Between reading the card and writing it: where a review in another tab lands.
    applyStruggleBoost: async (...args: Parameters<typeof actual.applyStruggleBoost>) => {
      await holder.beforeBoost?.(args[0].id);
      return actual.applyStruggleBoost(...args);
    },
  };
});

import { POST as saveVocab } from "@/app/api/vocab/route";
import { captureAndSchedule } from "@/lib/capture/capture-service";
import { saveWord } from "@/lib/capture/save-words";
import { getDb, schema } from "@/lib/db";
import { DEMO_USER_ID as userId } from "@/lib/demo/seed-data";

const { vocabItems, fsrsCards } = schema;

function post(body: unknown): Promise<Response> {
  return saveVocab(
    new Request("http://localhost/api/vocab", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}
const wordsLike = (lemma: string) =>
  getDb().select().from(vocabItems).where(and(eq(vocabItems.userId, userId), eq(vocabItems.normalizedLemma, lemma)));
const cardsOf = (itemId: string) => getDb().select().from(fsrsCards).where(eq(fsrsCards.itemId, itemId));
const aiAnswers = (term: string) =>
  holder.generateForTask.mockResolvedValue({
    text: JSON.stringify({ term, contextMeaningAr: "معنى", contextExplanationAr: "شرح" }),
  });

beforeEach(() => {
  holder.generateForTask.mockReset().mockRejectedValue(new Error("down"));
  holder.embed.mockReset().mockResolvedValue(null);
  holder.beforeBoost = null;
  vi.stubEnv("DATABASE_URL", "");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("saving a word", () => {
  it.each([
    ["the app", (term: string) => post({ term, primaryMeaningAr: "معنى" })],
    ["quick capture", (text: string) => captureAndSchedule({ userId, text, known: { primaryMeaningAr: "معنى" } })],
  ])("keeps the new due date of a review that lands meanwhile, from %s", async (from, save) => {
    const term = `boost race ${from}`;
    await save(term);
    const [word] = await wordsLike(term);
    const [card] = await cardsOf(word.id);
    await getDb().update(fsrsCards).set({ due: new Date("2030-01-01"), reps: 1 }).where(eq(fsrsCards.id, card.id));

    const reviewed = new Date("2031-01-01");
    holder.beforeBoost = async (id) => {
      await getDb().update(fsrsCards).set({ due: reviewed, reps: 2 }).where(eq(fsrsCards.id, id));
    };
    await save(term);
    expect((await cardsOf(word.id))[0].due).toEqual(reviewed);
  });

  it("makes one word and one card when two saves arrive together", async () => {
    const save = () => post({ term: "double tap", primaryMeaningAr: "ضغطتين" });
    const statuses = (await Promise.all([save(), save()])).map((response) => response.status);
    expect(statuses.sort()).toEqual([200, 201]);
    const words = await wordsLike("double tap");
    expect(words).toHaveLength(1);
    expect(words[0].lookupStruggleCount).toBe(1);
    expect(await cardsOf(words[0].id)).toHaveLength(1);
  });

  it("starts over when the word goes away while it is being saved", async () => {
    const save = () => saveWord({ term: "vanish", primaryMeaningAr: "يختفي", sourceType: "manual" }, { userId });
    const first = await save();
    holder.beforeBoost = async () => {
      holder.beforeBoost = null;
      await getDb().delete(vocabItems).where(eq(vocabItems.id, first.item.id));
      await getDb().delete(fsrsCards).where(eq(fsrsCards.itemId, first.item.id));
    };
    const second = await save();
    expect(second.status).toBe("created");
    expect(await wordsLike("vanish")).toMatchObject([{ id: second.item.id }]);
    expect(await cardsOf(second.item.id)).toHaveLength(1);
  });

  it("keeps a context and a tag another save adds meanwhile", async () => {
    const save = (contextSentence: string, tag: string) =>
      captureAndSchedule({ userId, text: "in tandem", contextSentence, tags: [tag] });
    const { item } = await save("They work in tandem.", "work");
    holder.beforeBoost = async () => {
      holder.beforeBoost = null;
      await save("Two pumps run in tandem.", "podcast");
    };
    await save("We shipped it in tandem.", "news");
    const [word] = await wordsLike(item.normalizedLemma);
    expect(word.sourceContexts.map((context) => context.sentence).sort()).toEqual([
      "They work in tandem.",
      "Two pumps run in tandem.",
      "We shipped it in tandem.",
    ]);
    expect(word.tags).toEqual(expect.arrayContaining(["work", "podcast", "news"]));
  });

  it("uses the AI's meaning when the caller sends an empty one", async () => {
    aiAnswers("hold forth");
    const { item } = await captureAndSchedule({ userId, text: "hold forth", known: { primaryMeaningAr: " " } });
    expect(item.primaryMeaningAr).toBe("معنى");
  });

  it("reports a word as saved when only adding it to semantic search fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    // A vector of the wrong size: the database refuses it.
    holder.embed.mockResolvedValue([0.5]);
    expect((await post({ term: "no vector", primaryMeaningAr: "معنى" })).status).toBe(201);
  });

  it("adds a new word to semantic search", async () => {
    holder.embed.mockResolvedValue(new Array(768).fill(0.5));
    await post({ term: "index me", primaryMeaningAr: "فهرس" });
    expect(holder.embed).toHaveBeenCalledWith("index me — فهرس");
    expect((await wordsLike("index me"))[0].embedding).toHaveLength(768);
  });

  it("does not give a word the meaning of a longer idiom while the AI is down", async () => {
    const { item } = await captureAndSchedule({ userId, text: "cut" });
    expect(item).toMatchObject({ term: "cut", primaryMeaningAr: "" });
  });

  it("keeps two links from one site apart", async () => {
    const save = (url: string) => captureAndSchedule({ userId, url });
    const first = await save("https://www.youtube.com/watch?v=GiI3wjFWSXQ");
    const second = await save("https://www.youtube.com/watch?v=abcdefghijk");
    expect([first.status, second.status]).toEqual(["created", "created"]);
    expect(second.item.sourceUrl).toBe("https://www.youtube.com/watch?v=abcdefghijk");
    expect((await save("https://www.youtube.com/watch?v=GiI3wjFWSXQ&si=share1&utm_source=app")).item.id).toBe(first.item.id);
  });

  it("keeps a link's address out of its name and out of the text sent to the AI", async () => {
    const url = `https://docs.example.com/Shared?token=secret1#key=${"k".repeat(9000)}`;
    const { item } = await captureAndSchedule({ userId, url });
    expect(item.term).toMatch(/^Note from docs\.example\.com #[0-9a-f]{12}$/);
    expect(item.sourceUrl).toBe(url);
    const sentToAi = String(holder.embed.mock.lastCall);
    expect(sentToAi).toContain(item.term);
    expect(sentToAi).not.toContain("secret1");
  });

  it("knows a link again when its parameters come in another order", async () => {
    const first = await captureAndSchedule({ userId, url: "https://order.example.com/watch?v=abc&t=30" });
    const again = await captureAndSchedule({ userId, url: "https://order.example.com/watch?t=30&v=abc" });
    expect(again).toMatchObject({ status: "deduplicated", item: { id: first.item.id } });
  });

  it("keeps links apart that differ only in letter case, symbols or a site's own parameter", async () => {
    const urls = ["/wiki/C", "/wiki/c", "/wiki/C++", "/wiki?si=1", "/wiki?si=2"];
    for (const path of urls) {
      expect((await captureAndSchedule({ userId, url: `https://case.example.com${path}` })).status).toBe("created");
    }
  });

  it("keeps two pages of a site that routes by hash apart", async () => {
    const first = await captureAndSchedule({ userId, url: "https://hash.example.com/#/lesson/1" });
    const second = await captureAndSchedule({ userId, url: "https://hash.example.com/#/lesson/2" });
    expect([first.status, second.status]).toEqual(["created", "created"]);
  });

  it("finds a saved word by what was typed, even when the AI names its dictionary form", async () => {
    const first = await captureAndSchedule({ userId, text: "mulled over" });
    aiAnswers("mull over");
    const again = await captureAndSchedule({ userId, text: "mulled over" });
    expect(again).toMatchObject({ status: "deduplicated", item: { id: first.item.id, primaryMeaningAr: "معنى" } });
  });

  it("saves a new word under its dictionary form from every screen, with both sets of tags", async () => {
    aiAnswers("ponder on");
    await post({ term: "pondered on", tags: ["reader"] });
    aiAnswers("ruminate on");
    await captureAndSchedule({ userId, text: "ruminated on", tags: ["reader"] });
    for (const lemma of ["ponder on", "ruminate on"]) {
      const [word] = await wordsLike(lemma);
      expect(word.tags).toEqual(expect.arrayContaining(["reader", "manual"]));
    }
  });
});
