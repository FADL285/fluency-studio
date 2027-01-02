import { ThinkingLevel, type GoogleGenAI } from "@google/genai";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateForTask, streamForTask, thinkingLevelFor } from "@/lib/ai/generate";

const claimAiRequest = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/quota", () => ({ claimAiRequest }));
import { buildHighlightActionPrompt } from "@/lib/ai/prompts";

function fakeClient(usageMetadata?: Record<string, number>) {
  const generateContent = vi.fn().mockResolvedValue({ text: "{}", usageMetadata });
  return { ai: { models: { generateContent } } as unknown as GoogleGenAI, generateContent };
}

afterEach(() => vi.restoreAllMocks());

describe("generateForTask", () => {
  it("caps thinking on the primary model and keeps the rest of the config", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const { ai, generateContent } = fakeClient();
    await generateForTask(ai, "learner-1", "word_lookup", {
      model: "gemini-helium",
      contents: "swamped",
      config: { responseMimeType: "application/json" },
    });
    expect(generateContent).toHaveBeenCalledWith({
      model: "gemini-helium",
      contents: "swamped",
      config: {
        responseMimeType: "application/json",
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
  });

  it("counts every call against the learner's daily limit before calling Gemini", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const { ai, generateContent } = fakeClient();
    await generateForTask(ai, "learner-1", "word_lookup", { model: "gemini-helium", contents: "x" });
    expect(claimAiRequest).toHaveBeenCalledWith("learner-1");
    expect(claimAiRequest.mock.invocationCallOrder[0]).toBeLessThan(
      generateContent.mock.invocationCallOrder[0],
    );
  });

  it("does not call Gemini once the learner is over the limit", async () => {
    claimAiRequest.mockRejectedValueOnce(new Error("over the limit"));
    const { ai, generateContent } = fakeClient();
    await expect(
      generateForTask(ai, "learner-1", "word_lookup", { model: "gemini-helium", contents: "x" }),
    ).rejects.toThrow("over the limit");
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("gives grading more room than lookups", () => {
    expect(thinkingLevelFor("ielts_writing_grade", "gemini-helium")).toBe(ThinkingLevel.MEDIUM);
  });

  it("leaves Flash-Lite and Gemini before 3 on their own default", () => {
    expect(thinkingLevelFor("ielts_writing_grade", "gemini-3.5-flash-lite")).toBeUndefined();
    expect(thinkingLevelFor("word_lookup", "gemini-2.5-flash")).toBeUndefined();
    expect(thinkingLevelFor("word_lookup", "gemini-1.5-flash")).toBeUndefined();
  });

  it("logs the task and token counts but none of the learner's text", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { ai } = fakeClient({ promptTokenCount: 700, candidatesTokenCount: 500, thoughtsTokenCount: 90 });
    await generateForTask(ai, "learner-1", "speaking_journal", { model: "gemini-helium", contents: "my private day" });
    const line = info.mock.calls[0].join(" ");
    expect(line).toContain('"task":"speaking_journal"');
    expect(line).toContain('"input":700,"output":500,"thinking":90');
    expect(line).not.toContain("private");
  });

  it("is the only place that calls the text models", () => {
    const callers = readdirSync("src", { recursive: true, encoding: "utf8" })
      .filter((file) => /\.[cm]?[jt]sx?$/.test(file) && !file.includes("__tests__"))
      .filter((file) => /\bgenerateContent(Stream)?\b/.test(readFileSync(join("src", file), "utf8")));
    expect(callers).toEqual([join("lib", "ai", "generate.ts")]);
  });
});

describe("buildHighlightActionPrompt", () => {
  const base = { selection: "swamped", sentence: "I'm swamped today." };

  it("asks for a drill only when the learner wants to practise", () => {
    expect(buildHighlightActionPrompt({ ...base, action: "practice_now" })).toContain("microDrill");
    expect(buildHighlightActionPrompt({ ...base, action: "ask_ai" })).not.toContain("microDrill");
    expect(buildHighlightActionPrompt({ ...base, action: "more_examples" })).not.toContain("microDrill");
  });
});

describe("streamForTask", () => {
  const request = { model: "gemini-helium", contents: "x" };
  const chunk = (text: string, thought = false) => ({ candidates: [{ content: { parts: [{ text, thought }] } }] });
  function streamingClient(answer: (signal: AbortSignal) => AsyncGenerator<unknown>) {
    const generateContentStream = vi.fn(async (params: { config: { abortSignal: AbortSignal } }) =>
      answer(params.config.abortSignal),
    );
    return { ai: { models: { generateContentStream } } as unknown as GoogleGenAI, generateContentStream };
  }

  it("keeps the thinking apart from the answer and logs the tokens of the last piece", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { ai, generateContentStream } = streamingClient(async function* () {
      yield chunk("Checking the tenses", true);
      yield chunk("one ");
      yield { ...chunk("two"), usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 2 } };
    });
    const onText = vi.fn();
    const onThought = vi.fn();
    const answer = await streamForTask(ai, "learner-1", "assistant_chat", request, { onText, onThought }, 1000);
    expect(answer).toBe("one two");
    expect(onText.mock.calls.flat()).toEqual(["one ", "two"]);
    expect(onThought.mock.calls.flat()).toEqual(["Checking the tenses"]);
    expect(generateContentStream.mock.calls[0][0].config).toMatchObject({
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW, includeThoughts: true },
    });
    expect(info.mock.calls[0][1]).toContain('"output":2');
  });

  it("gives up on a model that goes silent, not on one that is slow but still writing", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const handlers = { onText: () => {}, onThought: () => {} };
    const slow = streamingClient(async function* () {
      for (const text of ["a", "b", "c", "d"]) {
        await wait(40);
        yield chunk(text);
      }
    });
    expect(await streamForTask(slow.ai, "learner-1", "assistant_chat", request, handlers, 100)).toBe("abcd");

    const silent = streamingClient(async function* (signal) {
      yield chunk("a");
      await new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("sdk abort"))));
    });
    await expect(
      streamForTask(silent.ai, "learner-1", "assistant_chat", request, handlers, 50),
    ).rejects.toMatchObject({ name: "TimeoutError" });
  });
});
