// @vitest-environment node
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as mcpPost } from "@/app/api/mcp/route";
import { DEMO_USER } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { getSpeakingOverviewForUser } from "@/lib/speaking/store";

/** Shadowing held in an assistant: its lines and saving it, through the MCP endpoint. */
vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return { ...actual, after: () => undefined };
});

const raw = async (name: string, args: unknown = {}) => {
  const response = await mcpPost(
    new Request("http://localhost:3000/api/mcp", {
      method: "POST",
      headers: {
        "x-demo-mcp": "1",
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }),
  );
  return (await response.json()).result;
};
const call = async (name: string, args: unknown = {}) => {
  const result = await raw(name, args);
  expect(result.isError, result.content[0].text).toBeFalsy();
  return JSON.parse(result.content[0].text);
};

type Line = { text: string; from: string; meaningAr: string | null };
const texts = (plan: { lines: Line[] }) => plan.lines.map((line) => line.text);
const practice = (lines: { text: string; result: string }[], over: object = {}) => ({
  practiceId: "plan-1",
  title: "Shadowing",
  lines,
  durationMinutes: 6,
  summaryAr: "الإيقاع بقى أحسن، كرّر الجملة التانية.",
  weakSounds: [{ sound: "/p/ vs /b/", exampleWord: "people", tipAr: "طلّع هوا مع الـ P." }],
  ...over,
});
const addLesson = () =>
  call("add_lesson", {
    courseTitle: "Plan Course",
    createCourse: true,
    lessonTitle: "Session 7: Risk",
    words: [
      { term: "mitigate risk", meaningAr: "يقلل المخاطر", exampleEn: "We test early to mitigate risk." },
      { term: "deadline", meaningAr: "ميعاد نهائي" },
    ],
    grammar: [{ title: "First conditional", explanationAr: "شرح", examples: ["If it rains, I'll stay home."] }],
  });
const MEDIA = "media-rachel-fast-speech";

beforeEach(async () => {
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("GEMINI_API_KEY", "");
  const db = getDb();
  await db.delete(schema.speakingCorrections);
  await db.delete(schema.speakingSessions);
  await db.delete(schema.pronunciationWeaknesses);
  await db.delete(schema.courses);
  await db.delete(schema.fsrsCards);
  await db.delete(schema.vocabItems);
});

describe("MCP get_shadowing_plan", () => {
  it("takes the lines from corrected mistakes and today's lesson, then fills up from Media", async () => {
    await addLesson();
    await call("save_speaking_session", {
      topic: "Work",
      spoken: true,
      durationMinutes: 5,
      transcript: "User: I am agree with you",
      summaryAr: "تمام",
      estimatedBand: 6,
      cefrEstimate: "B1",
      corrections: [{ userSentence: "I am agree with you", correctedSentence: "I agree with you.", explanationAr: "من غير am" }],
    });
    const plan = await call("get_shadowing_plan");
    expect(plan.title).toBe("Shadowing: Session 7: Risk");
    expect(plan.lines).toHaveLength(8);
    expect(plan.lines.slice(0, 3)).toMatchObject([
      { text: "I agree with you.", from: "mistake", meaningAr: null },
      { text: "We test early to mitigate risk.", from: "lesson" },
      { text: "If it rains, I'll stay home.", from: "grammar" },
    ]);
    expect(plan.lines[3].from).toBe("media");
    expect(plan.mediaChoices.map((item: { mediaId: string }) => item.mediaId)).toContain(MEDIA);
    expect(plan.howToShadow.length).toBeGreaterThan(0);
  });

  it("gives lines to a learner with nothing saved", async () => {
    const plan = await call("get_shadowing_plan");
    expect(plan).toMatchObject({ title: "Shadowing", weakSounds: [], media: null });
    expect(plan.lines).toHaveLength(8);
  });

  it("starts the next set with what went wrong, and moves clear lines to the back", async () => {
    await addLesson();
    const [first, second, third] = texts(await call("get_shadowing_plan"));
    await call("save_shadowing_practice", practice([
      { text: first!, result: "clear" },
      { text: second!, result: "again" },
      { text: third!, result: "clear" },
    ]));
    const next = await call("get_shadowing_plan");
    expect(next.lines[0]).toMatchObject({ text: second, from: "again" });
    expect(new Set(texts(next)).size).toBe(next.lines.length);
    expect(texts(next)).not.toContain(first);
    expect(next.weakSounds).toMatchObject([{ sound: "/p/ vs /b/" }]);

    // Once it comes out right, it stops leading the set.
    await getDb().update(schema.speakingSessions).set({ createdAt: new Date(Date.now() - 60_000) });
    await call("save_shadowing_practice", practice([{ text: second!, result: "clear" }]));
    expect((await call("get_shadowing_plan")).lines[0].from).not.toBe("again");
  });

  it("goes by the last result of a sentence said twice in one practice", async () => {
    const text = "I agree with you.";
    expect(await call("save_shadowing_practice", practice([{ text, result: "clear" }, { text, result: "again" }]))).toMatchObject({
      clearLines: 0,
      linesForNextTime: [text],
    });
    expect((await call("get_shadowing_plan")).lines[0]).toMatchObject({ text, from: "again" });
  });

  it("leaves out a sentence too long to save", async () => {
    const long = `We mitigate risk ${Array.from({ length: 20 }, () => "x".repeat(25)).join(" ")}`;
    await call("save_vocabulary_item", { term: "mitigate risk", meaningAr: "يقلل المخاطر", contextSentence: long });
    expect(texts(await call("get_shadowing_plan"))).not.toContain(long);
  });

  it("never offers the note about a mistake as a line", async () => {
    await call("save_vocabulary_item", { term: "I agree with you", meaningAr: "أنا متفق معاك" });
    await call("save_vocabulary_item", {
      term: "He works here",
      meaningAr: "هو شغال هنا",
      // What "Add to review" in Speak saves.
      contextSentence: 'What you said: "He work here" → Native speaker: "He works here"',
    });
    expect(texts(await call("get_shadowing_plan")).filter((line) => line.includes("He work here"))).toEqual([]);
    await call("log_grammar_mistake", { userSentence: "I am agree with you", correctedSentence: "I agree with you" });
    const items = await getDb().select().from(schema.vocabItems);
    expect(items.flatMap((item) => item.sourceContexts).some(({ sentence }) => sentence.startsWith("Mistake:"))).toBe(true);
    const lines = texts(await call("get_shadowing_plan"));
    expect(lines).toContain("I agree with you");
    expect(lines.filter((line) => line.includes("I am agree"))).toEqual([]);
  });

  it("doesn't pass off a grammar tip as the meaning of a line", async () => {
    await call("save_vocabulary_item", { term: "I agree with you", meaningAr: "أنا متفق معاك" });
    for (const [userSentence, correctedSentence, explanationAr] of [
      ["I am agree with you", "I agree with you", "من غير am"],
      ["He work here", "He works here", "بـ s"],
      ["She go home", "She goes home", "بـ es"],
    ]) await call("log_grammar_mistake", { userSentence, correctedSentence, explanationAr });
    const { lines } = (await call("get_shadowing_plan")) as { lines: Line[] };
    expect(lines.find((line) => line.text === "I agree with you")).toMatchObject({ meaningAr: null });
  });

  it("still has lines when every line came out right", async () => {
    const { mediaChoices } = await call("get_shadowing_plan");
    for (const { mediaId } of mediaChoices) {
      const lines = texts(await call("get_shadowing_plan", { mediaId })).map((text) => ({ text, result: "clear" }));
      await call("save_shadowing_practice", practice(lines));
    }
    expect((await call("get_shadowing_plan")).lines).toHaveLength(8);
  });

  it("shadows one Media item in order, and carries on where the learner stopped", async () => {
    const plan = await call("get_shadowing_plan", { mediaId: MEDIA });
    expect(plan.media).toMatchObject({ id: MEDIA, clearLines: 0 });
    expect(plan.lines.every((line: Line) => line.from === "media" && line.meaningAr)).toBe(true);

    await call("save_shadowing_practice", practice([
      { text: texts(plan)[0]!, result: "again" },
      { text: texts(plan)[1]!, result: "clear" },
    ]));
    const next = await call("get_shadowing_plan", { mediaId: MEDIA });
    expect(next.media.clearLines).toBe(1);
    // The line that went wrong stays, and so does the one not reached yet.
    expect(texts(next).slice(0, 2)).toEqual([texts(plan)[0], texts(plan)[2]]);
    expect(texts(await call("get_shadowing_plan", { mediaId: MEDIA, fromLine: 2 }))[0]).toBe(texts(plan)[1]);
    expect((await call("get_shadowing_plan", { mediaId: MEDIA, fromLine: 999 })).lines).toHaveLength(1);

    await call("save_shadowing_practice", practice(texts(plan).map((text) => ({ text, result: "clear" }))));
    expect(texts(await call("get_shadowing_plan", { mediaId: MEDIA }))).toEqual(texts(plan));
  });

  it("rejects an unknown item and another learner's", async () => {
    expect(await raw("get_shadowing_plan", { mediaId: "missing" })).toMatchObject({ isError: true });
    const db = getDb();
    await db.insert(schema.users).values({ id: "other", name: "Other", email: "other@example.com" });
    await db.insert(schema.mediaItems).values({ id: "private", userId: "other", title: "Private" });
    try {
      await db.insert(schema.transcriptSegments).values({
        id: "private-1", mediaItemId: "private", segmentIndex: 0, startSec: 0, endSec: 3, textEn: "This one is not yours.",
      });
      expect(await raw("get_shadowing_plan", { mediaId: "private" })).toMatchObject({ isError: true });
    } finally {
      await db.delete(schema.users).where(eq(schema.users.id, "other"));
    }
  });
});

describe("MCP save_shadowing_practice", () => {
  const lines = [
    { text: "I agree with you.", result: "clear" },
    { text: "We test early\nto mitigate risk.", result: "again" },
  ];

  it("counts the minutes and the sounds, but not as one of the day's conversations", async () => {
    await addLesson();
    const before = await call("get_today_plan");
    expect(await call("save_shadowing_practice", practice(lines))).toMatchObject({
      status: "saved",
      clearLines: 1,
      linesForNextTime: ["We test early to mitigate risk."],
      weakSounds: ["/p/ vs /b/"],
    });
    const after = await call("get_today_plan");
    expect(after.speakingMinutesToday - before.speakingMinutesToday).toBe(6);
    expect(after.speak).toEqual(before.speak);
    // No conversation to go back to, and no level made up for it.
    expect(await call("get_speaking_plan")).toMatchObject({ secondRound: null, lastSession: null });
    const overview = await getSpeakingOverviewForUser(DEMO_USER.id);
    expect(overview.sessions).toEqual([]);
    expect(overview.weakSounds).toContainEqual(expect.objectContaining({ phonemeOrPattern: "/p/ vs /b/", errorCount: 1 }));
  });

  it("saves the same call once, also when it arrives twice together", async () => {
    const answers = await Promise.all([
      call("save_shadowing_practice", practice(lines)),
      call("save_shadowing_practice", practice(lines)),
    ]);
    expect(answers.map((answer) => answer.status).sort()).toEqual(["already_saved", "saved"]);
    expect(await call("save_shadowing_practice", practice(lines))).toMatchObject({ status: "already_saved" });
    expect(await getDb().select().from(schema.speakingSessions)).toHaveLength(1);
    const [sound] = await getDb().select().from(schema.pronunciationWeaknesses);
    expect(sound?.errorCount).toBe(1);
  });

  it("saves the same lines again when they were practiced again", async () => {
    for (let i = 0; i < 2; i += 1) {
      const { practiceId } = await call("get_shadowing_plan");
      expect(await call("save_shadowing_practice", practice(lines, { practiceId }))).toMatchObject({ status: "saved" });
    }
    expect(await getDb().select().from(schema.speakingSessions)).toHaveLength(2);
  });

  it("counts a retry once when only its summary, minutes and sounds changed, but saves more lines", async () => {
    const { practiceId } = await call("get_shadowing_plan");
    const save = (overrides: object, of = lines) => call("save_shadowing_practice", practice(of, { practiceId, ...overrides }));
    expect(await save({})).toMatchObject({ status: "saved" });
    expect(await save({ summaryAr: "ملخص تاني", durationMinutes: 7, weakSounds: [] })).toMatchObject({ status: "already_saved" });
    expect(await save({}, [...lines, { text: "One more line.", result: "clear" }])).toMatchObject({ status: "saved" });
  });

  it("matches a retry after midnight", async () => {
    const { practiceId } = await call("get_shadowing_plan");
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T21:59:00Z") });
    try {
      expect(await call("save_shadowing_practice", practice(lines, { practiceId }))).toMatchObject({ status: "saved" });
      vi.setSystemTime(new Date("2027-01-01T22:01:00Z"));
      expect(await call("save_shadowing_practice", practice(lines, { practiceId }))).toMatchObject({ status: "already_saved" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("saves nothing when the sounds can't be saved", async () => {
    const db = getDb();
    await db.execute(sql`alter table pronunciation_weaknesses add constraint always_fails check (error_count < 0) not valid`);
    try {
      expect(await raw("save_shadowing_practice", practice(lines))).toMatchObject({ isError: true });
    } finally {
      await db.execute(sql`alter table pronunciation_weaknesses drop constraint always_fails`);
    }
    expect(await db.select().from(schema.speakingSessions)).toHaveLength(0);
  });

  it("refuses a practice without lines", async () => {
    expect(await raw("save_shadowing_practice", practice([]))).toMatchObject({ isError: true });
  });
});
