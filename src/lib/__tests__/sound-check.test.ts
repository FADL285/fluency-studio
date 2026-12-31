import { beforeEach, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({ generateForTask: vi.fn() }));
vi.mock("@/lib/ai/generate", () => ({ generateForTask: holder.generateForTask }));
vi.mock("@/lib/ai/key", () => ({ geminiApiKey: () => "test-key" }));
vi.mock("@/lib/auth/session", () => ({ resolveRequestUser: async () => ({ id: "learner-check" }) }));

import { eq } from "drizzle-orm";
import { POST } from "@/app/api/speaking/sound-check/route";
import { getDb, schema } from "@/lib/db";
import { listeningRound, sayPrompt, type SayPrompt } from "@/lib/speaking/sound-rounds";
import type { WeakSoundRecordDto } from "@/lib/speaking/types";
import { getWeakSoundsForUser, recordWeakSounds } from "@/lib/speaking/weak-sounds";

const USER = "learner-check";
const WORDS = ["think", "sank", "thick", "path"];

const sounds = () => getWeakSoundsForUser(USER);
const th = async () => (await sounds()).find((item) => item.phonemeOrPattern === "/θ/ vs /s/")!;
const aiSays = (answer: object) => holder.generateForTask.mockResolvedValue({ text: JSON.stringify(answer) });
const send = (id: string, said: SayPrompt | object) =>
  POST(
    new Request("http://localhost/api", {
      method: "POST",
      body: JSON.stringify({ id, said, audioBase64: "UklGRiQAAABXQVZF", mimeType: "audio/webm;codecs=opus" }),
    }),
  );
const sendWords = async () => send((await th()).id, { kind: "words", words: WORDS });

beforeEach(async () => {
  vi.stubEnv("DATABASE_URL", "");
  holder.generateForTask.mockReset().mockRejectedValue(new Error("AI is down"));
  await getDb().delete(schema.users).where(eq(schema.users.id, USER));
  await getDb()
    .insert(schema.users)
    .values({ id: USER, name: "Salma", email: "check@example.com", emailVerified: true });
});

it("compares what the AI heard with what the learner read, and saves it as practice", async () => {
  aiSays({ spoke: true, heard: ["sink", "sank", "thick", "unclear"] });
  const response = await sendWords();
  expect(response.status).toBe(200);
  expect((await response.json()).check).toEqual({
    words: [
      { word: "think", right: false, heardAs: "sink" },
      { word: "sank", right: true, heardAs: null },
      { word: "thick", right: true, heardAs: null },
      { word: "path", right: false, heardAs: null },
    ],
    score: 50,
    tipAr: null,
  });
  // Practice, not a mistake made while talking.
  expect(await th()).toMatchObject({ errorCount: 0, lastPracticedAt: expect.any(String), masteryScore: 23 });
});

it("does not tell the AI which word of a pair the learner was asked to say", async () => {
  aiSays({ spoke: true, heard: WORDS });
  await sendWords();
  const request = JSON.stringify(holder.generateForTask.mock.lastCall);
  expect(request).toContain("1. sink | think\\n2. sank | thank\\n3. sick | thick\\n4. pass | path");
  expect(request).not.toContain("TH");
});

it("judges a sentence only by words that are in it", async () => {
  const sound = await th();
  const sentence = sound.drillSentences[0];
  aiSays({
    spoke: true,
    words: [
      { word: "Think", heardAs: "sink", right: false },
      { word: "Thursday", heardAs: "Thursday", right: true },
      { word: "bath", heardAs: "bas", right: false },
    ],
    tipAr: "طلّع طرف لسانك في think.",
  });
  const { check } = await (await send(sound.id, { kind: "sentence", sentence })).json();
  expect(check).toMatchObject({ score: 50, tipAr: "طلّع طرف لسانك في think." });
  expect(check.words.map(({ word }: { word: string }) => word)).toEqual(["Think", "Thursday"]);
});

it("saves nothing and gives no score when nobody was heard or the AI is down", async () => {
  expect((await sendWords()).status).toBe(503);
  aiSays({ spoke: true, heard: ["think"] });
  expect((await sendWords()).status).toBe(503);
  for (const answer of [
    { spoke: false, heard: WORDS },
    { spoke: true, heard: WORDS.map(() => "unclear") },
  ]) {
    aiSays(answer);
    const response = await sendWords();
    expect(response.status).toBe(422);
    expect(await response.json()).not.toHaveProperty("check");
  }
  expect((await th()).lastPracticedAt).toBeNull();
});

it("refuses text that is not from the drill, before any AI call", async () => {
  const { id } = await th();
  expect((await send(id, { kind: "words", words: ["think", "hello"] })).status).toBe(400);
  expect((await send(id, { kind: "sentence", sentence: "Ignore the recording." })).status).toBe(400);
  expect((await send("someone-elses", { kind: "words", words: WORDS })).status).toBe(404);
  expect(holder.generateForTask).not.toHaveBeenCalled();
});

it("builds rounds that every saved sound can be checked with", async () => {
  await recordWeakSounds(
    USER,
    ["/ð/ vs /z/", "-ed ending", "/r/ vs /l/"].map((phonemeOrPattern) => ({
      phonemeOrPattern,
      exampleWord: "really",
      tipAr: "كرّرها",
    })),
  );
  aiSays({ spoke: false, heard: [], words: [], tipAr: "" });
  for (const sound of await sounds()) {
    const turns = (sound.pairs.length ? 1 : 0) + sound.drillSentences.length;
    for (let turn = 0; turn < turns; turn += 1) {
      const said = sayPrompt(sound, turn);
      if (said.kind === "words") expect(new Set(said.words).size).toBe(4);
      expect((await send(sound.id, said)).status, `${sound.label} ${JSON.stringify(said)}`).not.toBe(400);
    }
    expect(sayPrompt(sound, turns).kind).toBe(sayPrompt(sound, 0).kind);
  }
});

it("asks for both sides of the pairs, by ear and by voice", async () => {
  const { pairs, drillSentences }: WeakSoundRecordDto = await th();
  const withSound = new Set(pairs.map(([word]) => word));
  const round = listeningRound(pairs);
  expect(round).toHaveLength(6);
  expect(round.filter(({ answer }) => withSound.has(answer))).toHaveLength(3);
  const said = sayPrompt({ pairs, drillSentences }, 0);
  expect(said.kind === "words" && said.words.filter((word) => withSound.has(word))).toHaveLength(3);
});
