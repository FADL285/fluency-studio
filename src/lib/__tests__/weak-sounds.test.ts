import { beforeEach, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({ generateForTask: vi.fn(), demo: false }));
vi.mock("@/lib/ai/generate", () => ({ generateForTask: holder.generateForTask }));
vi.mock("@/lib/ai/key", () => ({ geminiApiKey: () => "test-key" }));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  isDemoMode: () => holder.demo,
}));
vi.mock("@/lib/auth/session", () => ({ resolveRequestUser: async () => ({ id: "learner-sounds" }) }));

import { eq } from "drizzle-orm";
import { POST as shadowing } from "@/app/api/shadowing/evaluate/route";
import { POST as finishSession } from "@/app/api/speaking/session/route";
import { getDb, schema } from "@/lib/db";
import { getWeakSoundsForUser, practiceWeakSoundForUser, recordWeakSounds, weakSoundName } from "@/lib/speaking/weak-sounds";

const USER = "learner-sounds";
const AUDIO = { audioBase64: "UklGRiQAAABXQVZFZm10IBAAAAABAAEA", mimeType: "audio/webm" };
const heard = (phonemeOrPattern: string) => ({ phonemeOrPattern, exampleWord: "paper", tipAr: "طلّع هوا مع الـ P" });

function post(body: unknown): Request {
  return new Request("http://localhost/api", { method: "POST", body: JSON.stringify(body) });
}

async function errors(): Promise<Record<string, number>> {
  const rows = await getWeakSoundsForUser(USER);
  return Object.fromEntries(rows.filter((row) => row.errorCount > 0).map((row) => [row.phonemeOrPattern, row.errorCount]));
}

beforeEach(async () => {
  vi.stubEnv("DATABASE_URL", "");
  holder.demo = false;
  holder.generateForTask.mockReset().mockRejectedValue(new Error("AI is down"));
  const db = getDb();
  await db.delete(schema.users).where(eq(schema.users.id, USER));
  await db.delete(schema.aiCache);
  await db.insert(schema.users).values({ id: USER, name: "Salma", email: "sounds@example.com", emailVerified: true });
});

it("counts one sound once, whatever name it was reported under", async () => {
  await recordWeakSounds(USER, [heard("/p/ vs /b/ aspiration"), heard("/P/ vs /B/")]);
  await recordWeakSounds(USER, [heard("Aspirated P (/pʰ/)"), heard("Schwa /ə/ reduction")]);
  await recordWeakSounds(USER, [heard("/θ/ vs /s/ (voiceless th)"), heard("-ed ending (/t/)"), heard("-ed endings")]);
  expect(await errors()).toEqual({ "/p/ vs /b/": 2, "Schwa /ə/": 1, "/θ/ vs /s/": 1, "-ed ending": 1 });
});

it("keeps sounds apart that only look alike, and sounds it does not know", async () => {
  await recordWeakSounds(USER, [heard("/ð/ vs /z/ (voiced th)"), heard("/v/ vs /w/"), heard("Diphthong /əʊ/")]);
  expect(await errors()).toEqual({ "/ð/ vs /z/": 1, "/v/ vs /w/": 1, "Diphthong /əʊ/": 1 });
});

it("reads a contrast in either order, and does not mix it up with another one", () => {
  for (const name of ["/v/ vs /f/", "/f/ vs /v/", "/v/ and /f/", "/v/"]) expect(weakSoundName(name)).toBe("/v/ vs /f/");
  for (const name of ["/æ/ vs /e/", "/e/ vs /æ/"]) expect(weakSoundName(name)).toBe("/æ/ vs /e/");
  for (const name of ["/w/ vs /v/", "/v/ vs /b/", "/f/ vs /p/", "/ʌ/ vs /æ/", "/æ/ vs /ʌ/"]) {
    expect(weakSoundName(name)).toBe(name);
  }
});

it("lowers mastery on an error but does not count it as practice", async () => {
  const sound = (await getWeakSoundsForUser(USER)).find((item) => item.phonemeOrPattern === "/p/ vs /b/")!;
  await practiceWeakSoundForUser(USER, sound.id, 90);
  const before = (await getWeakSoundsForUser(USER)).find((item) => item.id === sound.id)!;
  const [after] = await recordWeakSounds(USER, [heard("/p/ vs /b/ aspiration")]);
  expect(after).toMatchObject({ id: sound.id, errorCount: 1, lastPracticedAt: before.lastPracticedAt });
  expect(after.masteryScore).toBeLessThan(before.masteryScore);
});

it("adds up errors reported at the same moment", async () => {
  await getWeakSoundsForUser(USER);
  await Promise.all([1, 2, 3].map(() => recordWeakSounds(USER, [heard("/r/ vs /l/")])));
  expect(await errors()).toEqual({ "/r/ vs /l/": 3 });
});

it("adds no error for sentence tips, where nobody spoke", async () => {
  const response = await shadowing(post({ targetText: "Please prepare the paper." }));
  expect(response.status).toBe(200);
  expect(await response.json()).not.toHaveProperty("detectedWeakSound");
  expect(await errors()).toEqual({});
});

it("adds no error for a recording the AI could not listen to", async () => {
  const response = await shadowing(
    post({ targetText: "Please prepare the paper.", spokenTranscript: "Please prepare the paper", ...AUDIO }),
  );
  expect(response.status).toBe(200);
  expect(await response.json()).not.toHaveProperty("detectedWeakSound");
  expect(await errors()).toEqual({});
});

it("adds the sound the AI heard in a recording", async () => {
  holder.generateForTask.mockResolvedValue({
    text: JSON.stringify({
      score: 70,
      stressFeedbackAr: "كويس",
      connectedSpeechFeedbackAr: "كويس",
      intonationFeedbackAr: "كويس",
      mispronouncedWords: [],
      detectedWeakSound: heard("/p/ vs /b/ aspiration"),
    }),
    model: "test-model",
  });
  const response = await shadowing(post({ targetText: "Please prepare the paper.", ...AUDIO }));
  expect((await response.json()).detectedWeakSound.phonemeOrPattern).toBe("/p/ vs /b/");
  expect(await errors()).toEqual({ "/p/ vs /b/": 1 });
});

const SESSION = {
  personaId: "casual_friend",
  turns: [{ role: "user", textEn: "I think people prefer another important problem." }],
};

it("does not guess weak sounds from spelling when the AI is down", async () => {
  const response = await finishSession(post({ ...SESSION, mode: "push_to_talk" }));
  expect(response.status).toBe(201);
  expect((await response.json()).detectedWeakSounds).toEqual([]);
  expect(await errors()).toEqual({});
});

it("adds no pronunciation error for a typed conversation", async () => {
  holder.generateForTask.mockResolvedValue({
    text: JSON.stringify({
      summaryAr: "شغل حلو",
      estimatedBand: 6.5,
      cefrEstimate: "B2",
      corrections: [],
      detectedWeakSounds: [{ ...heard("/p/ vs /b/"), label: "Aspirated P" }],
    }),
    model: "test-model",
  });
  await finishSession(post({ ...SESSION, mode: "text" }));
  expect(await errors()).toEqual({});
  const spoken = await finishSession(post({ ...SESSION, mode: "live" }));
  expect((await spoken.json()).detectedWeakSounds).toHaveLength(1);
  expect(await errors()).toEqual({ "/p/ vs /b/": 1 });
});

it("counts the sounds of a conversation that was typed first and spoken later, once", async () => {
  holder.generateForTask.mockResolvedValue({
    text: JSON.stringify({
      summaryAr: "شغل حلو",
      estimatedBand: 6.5,
      cefrEstimate: "B2",
      corrections: [],
      detectedWeakSounds: [{ ...heard("/p/ vs /b/"), label: "Aspirated P" }],
    }),
    model: "test-model",
  });
  const typed = { role: "user", textEn: "I typed this sentence.", typed: true };
  const spoken = { role: "user", textEn: "I bark my car here." };
  const finish = (mode: string, turns: object[]) =>
    finishSession(post({ mode, conversationId: "6f0c7d52-5f0e-4a53-9b0c-0d8c5a3f1e11", turns }));

  await finish("text", [typed]);
  expect(await errors()).toEqual({});
  await finish("push_to_talk", [typed, spoken]);
  expect(await errors()).toEqual({ "/p/ vs /b/": 1 });
  const prompt = JSON.stringify(holder.generateForTask.mock.lastCall);
  expect(prompt).toContain("never take a pronunciation weak sound from these lines:\\nI typed this sentence.");
  await finish("push_to_talk", [typed, spoken, spoken]);
  expect(await errors()).toEqual({ "/p/ vs /b/": 1 });
});

it("drops a sound the AI took from a typed line, and keeps one from a spoken line", async () => {
  const sound = (phonemeOrPattern: string, exampleWord: string) => ({
    ...heard(phonemeOrPattern),
    exampleWord,
    label: phonemeOrPattern,
  });
  holder.generateForTask.mockResolvedValue({
    text: JSON.stringify({
      summaryAr: "شغل حلو",
      estimatedBand: 6.5,
      cefrEstimate: "B2",
      corrections: [],
      detectedWeakSounds: [sound("/θ/ vs /s/", "Sink"), sound("/p/ vs /b/", "bark")],
    }),
    model: "test-model",
  });
  const turns = [
    { role: "user", textEn: "I sink so.", typed: true },
    { role: "user", textEn: "I bark my car here." },
  ];
  await finishSession(post({ mode: "push_to_talk", turns }));
  expect(await errors()).toEqual({ "/p/ vs /b/": 1 });
});

it("counts the sounds once when a conversation is saved twice at the same moment", async () => {
  holder.generateForTask.mockResolvedValue({
    text: JSON.stringify({
      summaryAr: "شغل حلو",
      estimatedBand: 6.5,
      cefrEstimate: "B2",
      corrections: [],
      detectedWeakSounds: [{ ...heard("/p/ vs /b/"), label: "Aspirated P" }],
    }),
    model: "test-model",
  });
  const typed = { role: "user", textEn: "I typed this sentence.", typed: true };
  const spoken = { role: "user", textEn: "I bark my car here." };
  const finishTwice = (conversationId: string, turns: object[]) =>
    Promise.all([1, 2].map(() => finishSession(post({ mode: "push_to_talk", conversationId, turns }))));

  const typedFirst = crypto.randomUUID();
  await finishSession(post({ mode: "text", conversationId: typedFirst, turns: [typed] }));
  await finishTwice(typedFirst, [typed, spoken]);
  expect(await errors()).toEqual({ "/p/ vs /b/": 1 });
  // The typed save arrives late, then the learner finishes again.
  await finishSession(post({ mode: "text", conversationId: typedFirst, turns: [typed] }));
  await finishTwice(typedFirst, [typed, spoken]);
  expect(await errors()).toEqual({ "/p/ vs /b/": 1 });
  await finishTwice(crypto.randomUUID(), [spoken]);
  expect(await errors()).toEqual({ "/p/ vs /b/": 2 });
});

it("keeps the feedback, the sounds and the day of a conversation that is finished again", async () => {
  const conversationId = crypto.randomUUID();
  const saidAt = ["2026-12-26T21:40:00Z", "2026-12-26T21:45:00Z", "2026-12-26T22:11:00Z", "2026-12-26T22:13:00Z"];
  const finish = async (turns: string[]) => {
    const body = {
      mode: "live",
      conversationId,
      durationSec: 1500,
      turns: turns.map((textEn, i) => ({ role: "user", textEn, createdAt: saidAt[i] })),
    };
    const response = await finishSession(post(body));
    expect(response.status).toBe(201);
    return response.json();
  };
  const sessions = () => getDb().select().from(schema.speakingSessions).where(eq(schema.speakingSessions.userId, USER));
  const mistake = {
    userSentence: "I explained him the plan.",
    correctedSentence: "I explained the plan to him.",
    errorType: "grammar",
    explanationAr: "بنقول explain to",
    severity: "medium",
  };
  const talk = "I explained him the plan.";
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T21:50:00Z") });
  try {
    holder.generateForTask.mockResolvedValueOnce({
      text: JSON.stringify({
        summaryAr: "شغل حلو",
        estimatedBand: 6.5,
        cefrEstimate: "B2",
        corrections: [mistake],
        detectedWeakSounds: [{ ...heard("/p/ vs /b/"), label: "Aspirated P" }],
      }),
      model: "test-model",
    });
    await finish([talk]);

    // Said more, but the AI is down now.
    const longer = await finish([talk, "We will roll it out slowly."]);
    expect(longer.session).toMatchObject({ feedbackAr: "شغل حلو", estimatedBand: 6.5 });
    expect(longer.corrections).toContainEqual(expect.objectContaining(mistake));
    expect(await errors()).toEqual({ "/p/ vs /b/": 1 });

    // Past midnight in Cairo. Sent again as it was, it stays on its day.
    vi.setSystemTime(new Date("2026-12-26T22:10:00Z"));
    await finish([talk, "We will roll it out slowly."]);
    expect((await sessions()).map((row) => row.createdAt.toISOString())).toEqual(["2026-12-26T21:50:00.000Z"]);

    // Carried on, it is practice on the new day too.
    await finish([talk, "We will roll it out slowly.", "Then we check the numbers.", "And we ship it."]);
    // Only the two minutes after midnight are new.
    expect((await sessions()).map((row) => row.durationSec).sort((a, b) => a - b)).toEqual([120, 1500]);
  } finally {
    vi.useRealTimers();
  }
});
