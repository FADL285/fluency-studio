import { beforeEach, describe, expect, it, vi } from "vitest";
import { isLiveIdle, LIVE_IDLE_LIMIT_MS } from "@/features/speaking/live-idle";
import { lookupFromVault } from "@/lib/capture/vault-lookup";
import { createDemoStudyData } from "@/lib/demo/seed-data";

const { generateForTask } = vi.hoisted(() => ({ generateForTask: vi.fn() }));
vi.mock("@/lib/ai/generate", () => ({ generateForTask }));
// These tests cover a signed-in learner's AI paths on top of the local demo
// database, so let the key through; demo-ai-key.test.ts covers the demo block.
vi.mock("@/lib/ai/key", () => ({ geminiApiKey: () => "test-key" }));

import { lookupWordInContext } from "@/lib/ai/client";
import { POST as lookup } from "@/app/api/text/lookup/route";
import { POST as dictation } from "@/app/api/media/dictation/route";

function post(body: unknown) {
  return new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function aiAnswers(json: unknown) {
  generateForTask.mockResolvedValue({ text: JSON.stringify(json) });
}

beforeEach(() => {
  generateForTask.mockReset();
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("GEMINI_API_KEY", "test-key");
});

describe("word lookup", () => {
  const saved = createDemoStudyData().vocab[0];

  it("answers a saved word from the vault without the AI, in any sentence", async () => {
    const response = await lookup(post({ word: saved.term, sentence: "A sentence never seen before." }));
    expect(await response.json()).toMatchObject({
      source: "vault",
      contextMeaningAr: saved.primaryMeaningAr,
      alreadySaved: true,
    });
    expect(generateForTask).not.toHaveBeenCalled();
  });

  it("asks the AI about a saved word when the learner wants this sentence explained", async () => {
    aiAnswers({ term: saved.term, contextMeaningAr: "معنى الجملة دي", allMeanings: [], collocations: [] });
    const response = await lookup(
      post({ word: saved.term, sentence: "Another new sentence.", explainInContext: true }),
    );
    const body = await response.json();
    expect(body).toMatchObject({ contextMeaningAr: "معنى الجملة دي", alreadySaved: true });
    expect(body.source).not.toBe("vault");
    expect(generateForTask).toHaveBeenCalledTimes(1);
  });

  it("still asks the AI about a word that isn't saved", async () => {
    aiAnswers({ term: "zephyr", contextMeaningAr: "نسمة", allMeanings: [], collocations: [] });
    await lookup(post({ word: "zephyr", sentence: "A zephyr blew." }));
    expect(generateForTask).toHaveBeenCalledTimes(1);
  });

  it("doesn't serve the placeholder saved while the AI was down", () => {
    expect(lookupFromVault({ ...saved, primaryMeaningAr: 'تعبير محفوظ للمراجعة: "x"' })).toBeNull();
  });

  it("keeps a real saved meaning whose explanation is only a placeholder", () => {
    expect(lookupFromVault({ ...saved, nuanceAr: "ضيف GEMINI_API_KEY لو حابب تحليل AI مباشر لأي كلمة جديدة، أو احفظه في خزنتك لمراجعته بالـ FSRS." })).toMatchObject({
      contextMeaningAr: saved.primaryMeaningAr,
      contextExplanationAr: "",
      allMeanings: [],
    });
  });

  it("labels the fallback as a saved meaning only when the word has a real one", async () => {
    generateForTask.mockRejectedValue(new Error("down"));
    const ask = (existingItem: typeof saved) =>
      lookupWordInContext({ userId: "learner-1", word: "zephyr", sentence: "A zephyr, while the AI is down.", existingItem });
    expect((await ask(saved)).source).toBe("vault");
    expect((await ask({ ...saved, primaryMeaningAr: 'تعبير محفوظ للمراجعة: "x"' })).source).toBeUndefined();
  });
});

describe("dictation check", () => {
  const attempt = { targetText: "I should have called you", attemptText: "I should of call you" };

  it("scores a wrong attempt without the AI and offers the tip", async () => {
    const body = await (await dictation(post(attempt))).json();
    expect(body).toMatchObject({ aiTip: false, canAskAi: true });
    expect(body.coachTipAr).toBe(body.diff.feedbackAr);
    expect(generateForTask).not.toHaveBeenCalled();
  });

  it("calls the AI only when the learner asks", async () => {
    aiAnswers({ coachTipAr: "نصيحة" });
    const body = await (await dictation(post({ ...attempt, withAiTip: true }))).json();
    expect(body).toMatchObject({ aiTip: true, coachTipAr: "نصيحة" });
  });

  it("reports a failed AI tip so the learner can retry", async () => {
    generateForTask.mockRejectedValue(new Error("down"));
    const body = await (
      await dictation(post({ ...attempt, attemptText: "I should call", withAiTip: true }))
    ).json();
    expect(body).toMatchObject({ aiTip: false, canAskAi: true });
  });
});

describe("isLiveIdle", () => {
  const silent = { lastActivityAt: 0, coachSpeaking: false, now: LIVE_IDLE_LIMIT_MS };

  it("ends only after the full silence, never while the coach talks", () => {
    expect(isLiveIdle(silent)).toBe(true);
    expect(isLiveIdle({ ...silent, now: LIVE_IDLE_LIMIT_MS - 1 })).toBe(false);
    expect(isLiveIdle({ ...silent, coachSpeaking: true })).toBe(false);
  });
});
