import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as mcpPost } from "@/app/api/mcp/route";
import { logGrammarMistakeWithFsrs } from "@/lib/capture/capture-service";
import { getDb, schema } from "@/lib/db";
import { DEMO_USER_ID } from "@/lib/demo/seed-data";

vi.mock("@/lib/ai/embeddings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/embeddings")>()),
  generateEmbedding768: async () => null,
}));

const { vocabItems, pronunciationWeaknesses, speakingCorrections } = schema;

async function getWeaknesses(args: Record<string, unknown> = {}) {
  const response = await mcpPost(
    new Request("http://localhost:3000/api/mcp", {
      method: "POST",
      headers: {
        "x-demo-mcp": "1",
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "get_weaknesses", arguments: args },
      }),
    }),
  );
  const { result } = await response.json();
  expect(result.isError).toBeFalsy();
  return JSON.parse(result.content[0].text) as {
    highestStruggleItems: { term: string; type: string }[];
    weaknessInsights: { category: string; summaryAr: string }[];
    pronunciationWeaknesses: { phonemeOrPattern: string; errorCount: number }[];
    recentCorrections: { errorType: string }[];
  };
}

const sound = (phonemeOrPattern: string, errorCount: number) => ({
  id: phonemeOrPattern,
  userId: DEMO_USER_ID,
  phonemeOrPattern,
  exampleWord: "think",
  tipAr: "طلع طرف لسانك",
  errorCount,
});

const categories = (insights: { category: string }[]) => new Set(insights.map((insight) => insight.category));

beforeEach(async () => {
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("GEMINI_API_KEY", "");
  const db = getDb();
  await db.delete(vocabItems);
  await db.delete(speakingCorrections);
  await db.delete(pronunciationWeaknesses);
  await db.insert(vocabItems).values({
    id: "struggle",
    userId: DEMO_USER_ID,
    term: "ballpark figure",
    normalizedLemma: "ballpark figure",
    type: "idiom",
    primaryMeaningAr: "رقم تقريبي",
    lookupStruggleCount: 3,
  });
  await db.insert(pronunciationWeaknesses).values([sound("/θ/ vs /s/", 2), sound("/p/ vs /b/", 0)]);
  for (const errorType of ["grammar", "phrasing"] as const) {
    await logGrammarMistakeWithFsrs({
      userId: DEMO_USER_ID,
      userSentence: `wrong ${errorType}`,
      correctedSentence: `right ${errorType}`,
      errorType,
    });
  }
});

describe("MCP get_weaknesses", () => {
  it("returns only grammar for grammar", async () => {
    const result = await getWeaknesses({ category: "grammar" });
    expect(result.highestStruggleItems.map((item) => item.term)).toEqual(["right grammar"]);
    expect(result.recentCorrections.map((row) => row.errorType)).toEqual(["grammar"]);
    expect(result.pronunciationWeaknesses).toEqual([]);
    expect(categories(result.weaknessInsights)).toEqual(new Set(["grammar"]));
  });

  it("returns only sounds the learner got wrong for pronunciation", async () => {
    const result = await getWeaknesses({ category: "pronunciation" });
    expect(result.highestStruggleItems).toEqual([]);
    expect(result.recentCorrections).toEqual([]);
    expect(result.pronunciationWeaknesses).toMatchObject([{ phonemeOrPattern: "/θ/ vs /s/", errorCount: 2 }]);
    expect(categories(result.weaknessInsights)).toEqual(new Set(["pronunciation"]));
  });

  it("returns looked-up words for vocab, unnatural phrasing for fluency, and accepts ielts", async () => {
    const vocab = await getWeaknesses({ category: "vocab" });
    expect(vocab.highestStruggleItems.map((item) => item.term)).toEqual(["ballpark figure"]);
    expect(vocab.recentCorrections).toEqual([]);
    // One word looked up three times is one word, not three.
    expect(vocab.weaknessInsights[0].summaryAr).toContain("كلمات دوّرت عليها تاني: 1");
    expect(vocab.weaknessInsights[0].summaryAr).not.toContain("كروت");

    const fluency = await getWeaknesses({ category: "fluency" });
    expect(fluency.recentCorrections.map((row) => row.errorType)).toEqual(["phrasing"]);

    const ielts = await getWeaknesses({ category: "ielts" });
    expect(ielts).toMatchObject({ highestStruggleItems: [], pronunciationWeaknesses: [], recentCorrections: [] });
    expect(ielts.weaknessInsights.every((insight) => insight.category === "ielts")).toBe(true);
  });

  it("does not count a repeated grammar mistake as a vocabulary weakness", async () => {
    const db = getDb();
    await db.delete(vocabItems);
    await db.delete(schema.fsrsCards);
    for (let i = 0; i < 2; i += 1) {
      await logGrammarMistakeWithFsrs({ userId: DEMO_USER_ID, userSentence: "I am agree", correctedSentence: "I agree" });
    }
    expect(await getWeaknesses({ category: "vocab" })).toMatchObject({ highestStruggleItems: [], weaknessInsights: [] });
  });

  it("without a category returns every kind, but reports nothing the learner has no record of", async () => {
    const all = await getWeaknesses();
    expect(all.highestStruggleItems).toHaveLength(3);
    expect(all.recentCorrections).toHaveLength(2);

    const db = getDb();
    await db.delete(speakingCorrections);
    await db.delete(pronunciationWeaknesses);
    await db.insert(pronunciationWeaknesses).values(sound("/p/ vs /b/", 0));
    const none = await getWeaknesses();
    expect(none.pronunciationWeaknesses).toEqual([]);
    expect(categories(none.weaknessInsights)).not.toContain("pronunciation");
    expect(categories(none.weaknessInsights)).not.toContain("grammar");
  });
});
