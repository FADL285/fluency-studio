import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateForTask } = vi.hoisted(() => ({ generateForTask: vi.fn() }));
vi.mock("@/lib/ai/generate", () => ({ generateForTask }));
// A signed-in learner with Gemini configured, on the local demo database.
vi.mock("@/lib/ai/key", () => ({ geminiApiKey: () => "test-key" }));

import { lookupWordInContext } from "@/lib/ai/client";
import { AiQuotaExceededError } from "@/lib/ai/quota";
import { DEMO_USER_ID } from "@/lib/demo/seed-data";
import { generateOrGetMediaQuiz, listMediaLibrary } from "@/lib/media/store";
import { POST as journal } from "@/app/api/journal/route";
import { POST as importCertificate } from "@/app/api/benchmarks/import/route";
import { GET as listBenchmarks } from "@/app/api/benchmarks/route";

function post(body: unknown) {
  return new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const overLimit = () => generateForTask.mockRejectedValue(new AiQuotaExceededError(50));

beforeEach(() => {
  generateForTask.mockReset();
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("GEMINI_API_KEY", "test-key");
});

describe("when a learner is over the daily AI limit", () => {
  it("says why a new word has no explanation, without inventing one", async () => {
    overLimit();
    const lookup = await lookupWordInContext({
      userId: DEMO_USER_ID,
      word: "quixotic",
      sentence: "His quixotic plan never had a budget.",
    });
    expect(lookup.unavailableAr).toContain("خلصت طلبات الـ AI");
    expect(lookup).toMatchObject({ contextMeaningAr: "", contextExplanationAr: "", ipa: "", allMeanings: [] });
  });

  it("answers a quiz from the fallback without caching it, so AI writes it after the reset", async () => {
    const { items } = await listMediaLibrary({ userId: DEMO_USER_ID });
    const mediaItem = { ...items[0], id: `quota-quiz-${Date.now()}` };

    overLimit();
    const refused = await generateOrGetMediaQuiz({ userId: DEMO_USER_ID, mediaItem });
    expect(refused).toMatchObject({ cached: false, model: "fallback" });
    expect(refused.questions.length).toBeGreaterThan(0);

    const aiQuestions = [
      { id: "a", type: "comprehension", question: "What happened?", options: ["A", "B", "C", "D"], correctIndex: 1, explanationAr: "شرح" },
      { id: "b", type: "vocab", question: "Meaning of X?", options: ["A", "B", "C", "D"], correctIndex: 2, explanationAr: "شرح" },
    ];
    generateForTask.mockReset();
    generateForTask.mockResolvedValue({ text: JSON.stringify(aiQuestions) });
    const generated = await generateOrGetMediaQuiz({ userId: DEMO_USER_ID, mediaItem });
    expect(generated.cached).toBe(false);
    expect(generated.questions.map((q) => q.question)).toEqual(["What happened?", "Meaning of X?"]);
  });

  it("keeps a voice-only journal entry unsaved and answers 429, so the recording can be sent again", async () => {
    overLimit();
    const response = await journal(
      post({ audioBase64: "UklGRiQAAABXQVZFZm10IBAAAAABAAEA", mimeType: "audio/webm", promptEn: "Describe your day" }),
    );
    expect(response.status).toBe(429);
    expect((await response.json()).error).toMatch(/midnight Cairo time/);
  });

  it("saves no benchmark from a certificate it could not read", async () => {
    const before = (await (await listBenchmarks(new Request("http://localhost/api"))).json()).benchmarks.length;
    overLimit();
    const response = await importCertificate(
      post({ fileBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", mimeType: "image/png", fileName: "certificate.png" }),
    );
    expect(response.status).toBe(429);
    const after = (await (await listBenchmarks(new Request("http://localhost/api"))).json()).benchmarks.length;
    expect(after).toBe(before);
  });
});
