import { ThinkingLevel, type GoogleGenAI } from "@google/genai";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateForTask, thinkingLevelFor } from "@/lib/ai/generate";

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
