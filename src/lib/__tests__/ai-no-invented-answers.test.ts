import { beforeEach, describe, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({ generateForTask: vi.fn(), key: "test-key" as string | null, demo: true }));
vi.mock("@/lib/ai/generate", () => ({ generateForTask: holder.generateForTask }));
vi.mock("@/lib/ai/key", () => ({ geminiApiKey: () => holder.key }));
// The data still lives in the local demo database; only what the app believes about it changes.
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  isDemoMode: () => holder.demo,
}));

vi.mock("@/lib/auth/session", async () => {
  const { DEMO_USER_ID } = await import("@/lib/demo/seed-data");
  return { resolveRequestUser: async () => ({ id: DEMO_USER_ID }) };
});

import { GET as listBenchmarks } from "@/app/api/benchmarks/route";
import { POST as importCertificate } from "@/app/api/benchmarks/import/route";
import { GET as listJournal, POST as journal } from "@/app/api/journal/route";
import { POST as shadowing } from "@/app/api/shadowing/evaluate/route";
import { POST as speakingTurn } from "@/app/api/speaking/turn/route";
import { DEMO_USER_ID } from "@/lib/demo/seed-data";
import { generateOrGetMediaQuiz, listMediaLibrary } from "@/lib/media/store";

const { generateForTask } = holder;
const AUDIO = { audioBase64: "UklGRiQAAABXQVZFZm10IBAAAAABAAEA", mimeType: "audio/webm" };
const IMAGE = { fileBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB", mimeType: "image/png", fileName: "certificate.png" };

function post(body: unknown): Request {
  return new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
const get = () => new Request("http://localhost/api");
const countJournal = async () => (await (await listJournal(get())).json()).entries.length as number;
const countBenchmarks = async () => (await (await listBenchmarks(get())).json()).benchmarks.length as number;

beforeEach(() => {
  generateForTask.mockReset();
  generateForTask.mockRejectedValue(new Error("connection reset"));
  holder.key = "test-key";
  holder.demo = true;
  vi.stubEnv("DATABASE_URL", "");
});

describe("when the AI fails", () => {
  it("does not save a journal entry the learner never said", async () => {
    const before = await countJournal();
    const response = await journal(post({ ...AUDIO, promptEn: "Describe your day" }));
    expect(response.status).toBe(503);
    expect(await countJournal()).toBe(before);
  });

  it("does not put words in the learner's mouth in a spoken turn", async () => {
    const response = await speakingTurn(post({ personaId: "casual_friend", ...AUDIO }));
    expect(response.status).toBe(503);
    expect(await response.json()).not.toHaveProperty("userTranscript");
  });

  it("does not score a shadowing recording nobody heard", async () => {
    const response = await shadowing(post({ targetText: "I think so.", ...AUDIO }));
    expect(response.status).toBe(503);
    expect(await response.json()).not.toHaveProperty("score");
  });

  it("still answers a typed turn, whose words are known", async () => {
    const response = await speakingTurn(post({ personaId: "casual_friend", userText: "Work was busy." }));
    expect(response.status).toBe(200);
    expect((await response.json()).userTranscript).toBe("Work was busy.");
  });

  it("does not save a score for a certificate it could not read", async () => {
    const before = await countBenchmarks();
    const response = await importCertificate(post(IMAGE));
    expect(response.status).toBe(503);
    expect(await countBenchmarks()).toBe(before);
  });

  it.each([
    ["IELTS 7.5", 7.5],
    ["IELTS 3.5", 3.5],
    ["Band 3", 3],
  ])("uses the score the learner wrote in the notes: %s", async (manualNotes, band) => {
    const response = await importCertificate(post({ ...IMAGE, manualNotes }));
    expect(response.status).toBe(201);
    expect((await response.json()).benchmark.ieltsEquiv).toBe(band);
  });

  it("does not take another number in the notes for a score", async () => {
    const response = await importCertificate(post({ ...IMAGE, manualNotes: "Took IELTS 2 years ago" }));
    expect(response.status).toBe(503);
  });

  it("asks for the quiz again next time instead of keeping the built-in one", async () => {
    const { items } = await listMediaLibrary({ userId: DEMO_USER_ID });
    const mediaItem = { ...items[0], id: `failed-quiz-${Date.now()}`, title: `Failed quiz ${Date.now()}` };
    const failed = await generateOrGetMediaQuiz({ userId: DEMO_USER_ID, mediaItem });
    expect(failed).toMatchObject({ cached: false, model: "fallback" });

    const question = { type: "vocab", options: ["A", "B", "C", "D"], correctIndex: 1, explanationAr: "شرح" };
    generateForTask.mockReset();
    generateForTask.mockResolvedValue({
      text: JSON.stringify([{ ...question, question: "One?" }, { ...question, question: "Two?" }]),
    });
    const generated = await generateOrGetMediaQuiz({ userId: DEMO_USER_ID, mediaItem });
    expect(generated.questions.map((q) => q.question)).toEqual(["One?", "Two?"]);
  });
});

describe("when a real deployment has no Gemini key", () => {
  beforeEach(() => {
    holder.key = null;
    holder.demo = false;
  });

  it("refuses a voice-only journal entry", async () => {
    expect((await journal(post({ ...AUDIO }))).status).toBe(503);
  });

  it("refuses a voice-only speaking turn", async () => {
    expect((await speakingTurn(post({ personaId: "casual_friend", ...AUDIO }))).status).toBe(503);
  });

  it("refuses a certificate without a readable score", async () => {
    const before = await countBenchmarks();
    expect((await importCertificate(post(IMAGE))).status).toBe(503);
    expect(await countBenchmarks()).toBe(before);
  });
});

describe("in Local Demo Mode", () => {
  it("keeps the sample transcripts and the sample score", async () => {
    holder.key = null;
    expect((await journal(post({ ...AUDIO }))).status).toBe(201);
    expect((await speakingTurn(post({ personaId: "casual_friend", ...AUDIO }))).status).toBe(200);
    expect((await importCertificate(post(IMAGE))).status).toBe(201);
  });
});
