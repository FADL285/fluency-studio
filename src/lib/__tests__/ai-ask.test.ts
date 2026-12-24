import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const holder = vi.hoisted(() => ({ generateForTask: vi.fn(), key: "test-key" as string | null }));
vi.mock("@/lib/ai/generate", () => ({ generateForTask: holder.generateForTask }));
vi.mock("@/lib/ai/key", () => ({ geminiApiKey: () => holder.key }));

import { askAi, refusalFor, toGeminiSchema, type AiQuestion } from "@/lib/ai/ask";
import { readBase64Upload } from "@/lib/ai/attachment";
import { FALLBACK_GEMINI_MODEL, PRIMARY_GEMINI_MODEL } from "@/lib/ai/gemini";
import { AiQuotaExceededError } from "@/lib/ai/quota";

const { generateForTask } = holder;
const shape = z.object({ answerAr: z.string().trim().min(1) });
type Answer = z.infer<typeof shape>;

let prompts = 0;
/** Each question is new unless a test repeats it, because the cache outlives a test. */
function question(overrides: Partial<AiQuestion<Answer>> = {}): AiQuestion<Answer> {
  prompts += 1;
  return {
    task: "highlight_action",
    userId: "learner-1",
    context: "general",
    prompt: `Question ${prompts} at ${Date.now()}`,
    shape,
    ...overrides,
  };
}
const answers = (text: string) => ({ text });
const askedModels = () => generateForTask.mock.calls.map(([, , , request]) => request.model);

beforeEach(() => {
  generateForTask.mockReset();
  holder.key = "test-key";
  vi.stubEnv("DATABASE_URL", "");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("askAi", () => {
  it("reads an answer wrapped in a code fence and serves it from the cache next time", async () => {
    generateForTask.mockResolvedValue(answers('```json\n{"answerAr":" تمام "}\n```'));
    const asked = question();
    expect(await askAi(asked)).toMatchObject({ ok: true, data: { answerAr: "تمام" }, cached: false });
    expect(await askAi(asked)).toMatchObject({ ok: true, data: { answerAr: "تمام" }, cached: true });
    expect(generateForTask).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["prompt", { prompt: "Same words, other case" }, { prompt: "same words, other case" }],
    ["recording", { attachment: { mimeType: "audio/webm", base64: "AAAA" } }, { attachment: { mimeType: "audio/webm", base64: "aaaa" } }],
    ["field description", { shape }, { shape: z.object({ answerAr: z.string().describe("In Egyptian Arabic") }) }],
    ["role", { context: "general" }, { context: "ielts" }],
  ] as const)("treats another %s as another question", async (_what, first, second) => {
    generateForTask.mockResolvedValue(answers('{"answerAr":"أ"}'));
    const base = question();
    await askAi({ ...base, ...first });
    await askAi({ ...base, ...second });
    expect(generateForTask).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["is not JSON", "Sorry, I cannot"],
    ["misses a field", '{"other":1}'],
  ])("asks the fallback model when the answer %s", async (_what, text) => {
    generateForTask.mockResolvedValueOnce(answers(text)).mockResolvedValueOnce(answers('{"answerAr":"تمام"}'));
    expect(await askAi(question())).toMatchObject({ ok: true, model: FALLBACK_GEMINI_MODEL });
    expect(askedModels()).toEqual([PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]);
  });

  it("does not cache a failure, or write the answer to the logs", async () => {
    generateForTask.mockResolvedValue(answers("private words of the learner"));
    const asked = question();
    expect(await askAi(asked)).toMatchObject({ ok: false, reason: "error" });
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain("private words");

    generateForTask.mockResolvedValue(answers('{"answerAr":"تمام"}'));
    expect(await askAi(asked)).toMatchObject({ ok: true, cached: false });
  });

  it("asks again when the cached answer is of an older shape", async () => {
    generateForTask.mockResolvedValueOnce(answers('{"answerAr":"قديم"}'));
    const asked = question();
    await askAi(asked);
    generateForTask.mockResolvedValueOnce(answers('{"answerAr":"جديد","level":2}'));
    const answer = await askAi({ ...asked, shape: shape.extend({ level: z.number() }) });
    expect(answer).toMatchObject({ ok: true, cached: false, data: { level: 2 } });
  });

  it("never caches a question marked as uncached", async () => {
    generateForTask.mockResolvedValue(answers('{"answerAr":"تمام"}'));
    const asked = question({ uncached: true });
    await askAi(asked);
    await askAi(asked);
    expect(generateForTask).toHaveBeenCalledTimes(2);
  });

  it("says why there is no answer, and what to tell the learner", async () => {
    generateForTask.mockRejectedValue(new AiQuotaExceededError(50));
    const overLimit = await askAi(question());
    expect(overLimit).toMatchObject({ ok: false, reason: "daily_limit" });
    if (!overLimit.ok) expect(refusalFor(overLimit).status).toBe(429);

    holder.key = null;
    generateForTask.mockClear();
    const off = await askAi(question());
    expect(off).toMatchObject({ ok: false, reason: "off" });
    if (!off.ok) expect(refusalFor(off).status).toBe(503);
    expect(generateForTask).not.toHaveBeenCalled();
  });
});

describe("toGeminiSchema", () => {
  it("sends only the keywords Gemini supports, and asks for fields that have a default", () => {
    const schema = toGeminiSchema(
      z.object({
        title: z.string().trim().min(1),
        level: z.enum(["A1", "A2"]),
        score: z.number().min(0).max(9).nullable(),
        type: z.array(z.string()).default([]),
        scores: z.record(z.string(), z.number()),
      }),
    );
    expect(schema).toEqual({
      type: "object",
      properties: {
        title: { type: "string" },
        level: { type: "string", enum: ["A1", "A2"] },
        score: { anyOf: [{ type: "number", minimum: 0, maximum: 9 }, { type: "null" }] },
        type: { type: "array", items: { type: "string" } },
        scores: { type: "object", additionalProperties: { type: "number" } },
      },
      required: ["title", "level", "score", "type", "scores"],
    });
  });

  it("sends no schema for a shape that allows anything", () => {
    expect(toGeminiSchema(z.unknown())).toBeUndefined();
  });
});

describe("readBase64Upload", () => {
  it.each([
    ["AAAA", "audio/webm;codecs=opus", { base64: "AAAA", mimeType: "audio/webm" }],
    ["data:audio/mp4;codecs=mp4a;base64,BBBB", undefined, { base64: "BBBB", mimeType: "audio/mp4" }],
    ["CCCC", undefined, { base64: "CCCC", mimeType: "audio/webm" }],
    ["data:audio/mp4;base64,", undefined, null],
    ["  ", "audio/webm", null],
  ])("reads %s", (raw, mimeType, expected) => {
    expect(readBase64Upload(raw, mimeType, "audio/webm")).toEqual(expected);
  });
});
