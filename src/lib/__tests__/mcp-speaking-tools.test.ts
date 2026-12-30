// @vitest-environment node
import { and, eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as mcpPost } from "@/app/api/mcp/route";
import { GET as speakingGet, POST as speakingPost } from "@/app/api/speaking/session/route";
import { DEMO_USER } from "@/lib/auth/session";
import { correctionCard } from "@/lib/capture/capture-service";
import { getDb, schema } from "@/lib/db";
import { buildDailyPlan } from "@/lib/daily-plan/summary";
import { coachPlanInstructions } from "@/lib/speaking/practice-plan";
import { saveSpeakingSessionForUser } from "@/lib/speaking/store";
import { findWeakSounds } from "@/lib/speaking/weak-sounds";

/** A speaking practice held in an assistant: its plan and saving it, through the MCP endpoint. */
vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return { ...actual, after: () => undefined };
});

vi.mock("@/lib/speaking/weak-sounds", { spy: true });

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

const correction = (n: number, severity: string) => ({
  userSentence: `I wrong number ${n}`,
  correctedSentence: `I am right number ${n}`,
  explanationAr: "محتاجين am هنا.",
  errorType: "grammar",
  severity,
});
const session = (over: object = {}) => ({
  topic: "Risk at work",
  spoken: true,
  durationMinutes: 12,
  transcript: "Coach: How do you mitigate risk?\nUser: I mitigate risk with tests.",
  summaryAr: "كلامك واضح، ركّز على verb to be.",
  estimatedBand: 6.3,
  cefrEstimate: "B2",
  corrections: [
    correction(1, "low"),
    correction(2, "medium"),
    correction(3, "high"),
    correction(4, "medium"),
    correction(5, "high"),
  ],
  weakSounds: [{ sound: "/p/ vs /b/", exampleWord: "people", tipAr: "طلّع هوا مع الـ P." }],
  ...over,
});
const word = (term: string) => ({ term, meaningAr: `معنى ${term}` });
const addLesson = (lessonTitle: string, terms: string[]) =>
  call("add_lesson", {
    courseTitle: "Plan Course",
    createCourse: true,
    lessonTitle,
    words: terms.map(word),
    grammar: [{ title: `${lessonTitle} rule`, explanationAr: "شرح", examples: ["If it rains, I'll stay."] }],
  });
const correctionItems = () =>
  getDb()
    .select()
    .from(schema.vocabItems)
    .where(and(eq(schema.vocabItems.userId, DEMO_USER.id), eq(schema.vocabItems.type, "correction")));
const errorsOfP = async () => {
  const [sound] = await getDb()
    .select()
    .from(schema.pronunciationWeaknesses)
    .where(eq(schema.pronunciationWeaknesses.phonemeOrPattern, "/p/ vs /b/"));
  return sound?.errorCount;
};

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

describe("MCP get_speaking_plan", () => {
  it("uses the first lesson still to learn, and moves words the learner already said to the back", async () => {
    await addLesson("Old lesson", ["old word"]);
    await getDb().update(schema.fsrsCards).set({ state: 2, lastReview: new Date() });
    await addLesson("Session 7: Risk", ["mitigate risk", "trade-off", "asterisk", "rollout", "backlog", "deadline"]);

    const before = await call("get_speaking_plan");
    expect(before).toMatchObject({
      topic: "Session 7: Risk",
      lesson: { courseTitle: "Plan Course" },
      grammar: [{ title: "Session 7: Risk rule", example: "If it rains, I'll stay." }],
      lastSession: null,
    });
    expect(before.words).toHaveLength(5);
    expect(before.howToPractice.length).toBeGreaterThan(0);

    await call("save_speaking_session", session());
    const after = await call("get_speaking_plan");
    const terms = after.words.map((w: { term: string }) => w.term);
    expect(terms).toHaveLength(5);
    expect(terms).not.toContain("mitigate risk");
    expect(terms).toContain("asterisk");
    expect(after.lastSession).toMatchObject({ topic: "Risk at work" });
    // The serious mistakes come first, and a correction is not offered as a word.
    expect(after.secondRound.corrections.map((m: { userSentence: string }) => m.userSentence)).toEqual([
      "I wrong number 3",
      "I wrong number 5",
      "I wrong number 1",
      "I wrong number 2",
    ]);
    expect(after.weakSounds).toMatchObject([{ sound: "/p/ vs /b/" }]);
  });

  it("adds struggling words, follows a chosen lesson, and rejects an unknown one", async () => {
    const { lesson } = await addLesson("First", ["one thing"]);
    await addLesson("Second", ["other thing"]);
    await call("save_vocabulary_item", { term: "ballpark figure", meaningAr: "رقم تقريبي" });
    await call("save_vocabulary_item", { term: "ballpark figure", meaningAr: "رقم تقريبي" });

    const plan = await call("get_speaking_plan", { lessonId: lesson.id });
    expect(plan.topic).toBe("First");
    expect(plan.words).toMatchObject([
      { term: "one thing", reason: "lesson" },
      { term: "ballpark figure", reason: "struggling" },
    ]);
    expect(await raw("get_speaking_plan", { lessonId: "missing" })).toMatchObject({ isError: true });
  });

  it("puts every word said lately behind the others, lesson words too", async () => {
    await addLesson("Said", ["one thing", "other thing"]);
    for (let i = 0; i < 2; i += 1) await call("save_vocabulary_item", { term: "ballpark figure", meaningAr: "رقم" });
    await call("save_speaking_session", session({ transcript: "User: one thing and the other thing", corrections: [] }));
    const { words } = await call("get_speaking_plan");
    expect(words).toHaveLength(3);
    expect(words[0]).toMatchObject({ term: "ballpark figure", reason: "struggling" });
  });

  it("still answers for a learner with nothing saved, and gives the site's coach nothing to add", async () => {
    expect(await call("get_speaking_plan")).toMatchObject({ lesson: null, words: [], mistakes: [], weakSounds: [] });
    expect(await coachPlanInstructions(DEMO_USER.id)).toBe("");
  });

  it("gives the site's coach the same words and mistakes", async () => {
    await addLesson("Session 7: Risk", ["mitigate risk"]);
    await call("save_speaking_session", session({ transcript: "User: hello" }));
    const instructions = await coachPlanInstructions(DEMO_USER.id);
    for (const part of ["Session 7: Risk", "mitigate risk", "I wrong number 3", "Session 7: Risk rule"]) {
      expect(instructions).toContain(part);
    }
  });
});

describe("the second conversation of the day", () => {
  it("returns to the first one with its corrections, once", async () => {
    await call("save_speaking_session", session({ transcript: "User: no lesson yet" }));
    expect(await call("get_speaking_plan")).toMatchObject({ secondRound: null });
    await getDb().delete(schema.speakingSessions);

    const { lesson } = await addLesson("Session 7: Risk", ["mitigate risk"]);
    expect(await call("get_speaking_plan")).toMatchObject({ secondRound: null });
    await call("save_speaking_session", session({ transcript: "Coach: Hi\nUser: I wrong number 3 at work" }));

    const plan = await call("get_speaking_plan");
    expect(plan.secondRound).toMatchObject({ topic: "Risk at work", learnerSaid: "I wrong number 3 at work" });
    expect(plan.secondRound.corrections[0]).toMatchObject({ correctedSentence: "I am right number 3" });
    const shown = plan.secondRound.corrections.map((c: { correctedSentence: string }) => c.correctedSentence);
    expect(plan.mistakes.filter((m: { correctedSentence: string }) => shown.includes(m.correctedSentence))).toEqual([]);
    const instructions = await coachPlanInstructions(DEMO_USER.id);
    expect(instructions).toContain("second conversation today");
    expect(instructions).toContain("I wrong number 3 at work");
    expect(await call("get_today_plan")).toMatchObject({ speak: { talks: 1, goal: 2, done: false, sayAgain: true } });
    // A lesson picked by hand is a new conversation.
    expect(await call("get_speaking_plan", { lessonId: lesson.id })).toMatchObject({ secondRound: null });

    await call("save_speaking_session", session({ transcript: "User: I am right number 3 at work", corrections: [] }));
    expect(await call("get_speaking_plan")).toMatchObject({ secondRound: null });
    expect(await coachPlanInstructions(DEMO_USER.id)).not.toContain("second conversation today");
    expect(await call("get_today_plan")).toMatchObject({ speak: { talks: 2, done: true } });
  });

  it("doesn't begin while the learner carries on the first one after its report", async () => {
    await addLesson("Session 7: Risk", ["mitigate risk"]);
    const [first, second] = [crypto.randomUUID(), crypto.randomUUID()];
    const finish = async (conversationId: string, textEn: string) => {
      const turns = [{ role: "user", textEn }];
      const body = JSON.stringify({ mode: "text", conversationId, turns });
      const response = await speakingPost(new Request("http://localhost:3000/api/speaking/session", { method: "POST", body }));
      expect(response.status).toBe(201);
    };
    await finish(first, "I am agree with my team.");
    expect(await coachPlanInstructions(DEMO_USER.id, first)).not.toContain("second conversation today");
    expect(await coachPlanInstructions(DEMO_USER.id)).toContain("second conversation today");

    // Carried on after its own report, the second one still returns to the first.
    await finish(second, "I agree with my team now.");
    const instructions = await coachPlanInstructions(DEMO_USER.id, second);
    expect(instructions).toContain("What they said in their first conversation today: I am agree with my team.");
    expect(await coachPlanInstructions(DEMO_USER.id)).not.toContain("second conversation today");
  });

  it("keeps a correction of the first one when the learner makes the same mistake again", async () => {
    await addLesson("Session 7: Risk", ["mitigate risk"]);
    const [first, second] = [crypto.randomUUID(), crypto.randomUUID()];
    for (const conversationId of [first, second]) {
      const body = JSON.stringify({ mode: "text", conversationId, turns: [{ role: "user", textEn: "I am agree with my team." }] });
      const response = await speakingPost(new Request("http://localhost:3000/api/speaking/session", { method: "POST", body }));
      expect(response.status).toBe(201);
    }
    const repeated = await getDb().select().from(schema.speakingCorrections);
    expect(new Set(repeated.map((row) => row.sessionId)).size).toBe(2);
    const instructions = await coachPlanInstructions(DEMO_USER.id, second);
    const [, corrections] = instructions.split("Corrections they got after it:");
    expect(corrections).toContain("I am agree");
    expect(instructions.split("Corrections they got after it:")[0]).not.toContain("Mistakes they made before");
  });

  it("is over when the study day ends", async () => {
    await addLesson("Session 7: Risk", ["mitigate risk"]);
    await call("save_speaking_session", session());
    await getDb().update(schema.speakingSessions).set({ createdAt: new Date(Date.now() - 25 * 3_600_000) });
    expect(await call("get_speaking_plan")).toMatchObject({ secondRound: null });
  });
});

describe("coachPlanInstructions", () => {
  it("doesn't keep the coach waiting for a slow plan", async () => {
    vi.useFakeTimers();
    const select = vi.spyOn(getDb(), "select").mockImplementation(() => {
      const never: unknown = new Proxy(() => never, {
        get: (_, key) => (key === "then" ? () => undefined : never),
        apply: () => never,
      });
      return never as never;
    });
    try {
      const instructions = coachPlanInstructions(DEMO_USER.id);
      await vi.advanceTimersByTimeAsync(2000);
      expect(await instructions).toBe("");
    } finally {
      select.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe("MCP save_speaking_session", () => {
  it("shows the session on the Speak page and makes cards of the 3 most serious corrections", async () => {
    const saved = await call("save_speaking_session", session());
    expect(saved).toMatchObject({ status: "saved", correctionsSaved: 5, weakSounds: ["/p/ vs /b/"] });
    expect(saved.cardsForReview).toEqual(["I am right number 3", "I am right number 5", "I am right number 2"]);
    expect(await correctionItems()).toHaveLength(3);
    expect(await getDb().select().from(schema.fsrsCards)).toHaveLength(3);

    const page = await (await speakingGet(new Request("http://localhost:3000/api/speaking/session"))).json();
    expect(page.sessions).toMatchObject([
      { topic: "Risk at work", mode: "live", durationSec: 720, estimatedBand: 6.5, cefrEstimate: "B2" },
    ]);
    expect(page.corrections.map((c: { savedToFsrs: boolean }) => c.savedToFsrs)).toEqual([false, true, true, false, true]);
  });

  it("changes nothing when the call is repeated", async () => {
    await call("save_speaking_session", session());
    const before = await correctionItems();
    expect(await call("save_speaking_session", session())).toMatchObject({ status: "already_saved" });
    expect(await getDb().select().from(schema.speakingSessions)).toHaveLength(1);
    expect(await getDb().select().from(schema.speakingCorrections)).toHaveLength(5);
    expect(await correctionItems()).toEqual(before);
    expect(await errorsOfP()).toBe(1);
  });

  it("saves the session once when the same call arrives twice together", async () => {
    await call("save_speaking_session", session({ transcript: "User: warm up" }));
    const once = (await correctionItems())[0]!.lookupStruggleCount;
    for (const table of [schema.speakingCorrections, schema.speakingSessions, schema.pronunciationWeaknesses]) {
      await getDb().delete(table);
    }
    await getDb().delete(schema.fsrsCards);
    await getDb().delete(schema.vocabItems);

    await Promise.all([call("save_speaking_session", session()), call("save_speaking_session", session())]);
    expect(await getDb().select().from(schema.speakingSessions)).toHaveLength(1);
    expect(await getDb().select().from(schema.speakingCorrections)).toHaveLength(5);
    // One conversation is one struggle, however many times it was sent.
    expect((await correctionItems()).map((item) => item.lookupStruggleCount)).toEqual(Array(3).fill(once));
    expect(await errorsOfP()).toBe(1);
  });

  it("counts a mistake made again in another session as a struggle", async () => {
    const only = { corrections: [correction(3, "high")] };
    await call("save_speaking_session", session(only));
    const [first] = await correctionItems();
    await call("save_speaking_session", session({ ...only, transcript: "User: another talk" }));
    const items = await correctionItems();
    expect(items).toHaveLength(1);
    expect(items[0]!.lookupStruggleCount).toBe(first!.lookupStruggleCount + 1);
  });

  it.each([
    ["sounds", "pronunciation_weaknesses", "error_count < 0"],
    ["cards", "vocab_items", "lookup_struggle_count < 0"],
  ])("saves nothing when the %s can't be saved, so a retry saves and counts everything", async (_, table, never) => {
    const db = getDb();
    // One mistake is in the vault already, so this session counts one more struggle with it.
    await call("save_speaking_session", session({ corrections: [correction(3, "high")], weakSounds: [], transcript: "User: before" }));
    const struggles = async () =>
      (await correctionItems()).find((item) => item.term === "I am right number 3")!.lookupStruggleCount;
    const before = await struggles();

    await db.execute(sql.raw(`alter table ${table} add constraint always_fails check (${never}) not valid`));
    try {
      expect(await raw("save_speaking_session", session())).toMatchObject({ isError: true });
    } finally {
      await db.execute(sql.raw(`alter table ${table} drop constraint always_fails`));
    }
    expect(await db.select().from(schema.speakingSessions)).toHaveLength(1);
    expect(await struggles()).toBe(before);

    expect(await call("save_speaking_session", session())).toMatchObject({ status: "saved", weakSounds: ["/p/ vs /b/"] });
    expect(await struggles()).toBe(before + 1);
    expect(await correctionItems()).toHaveLength(3);
    expect(await errorsOfP()).toBe(1);
  });

  it("reports the save when reading the weak sounds back fails after it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(findWeakSounds).mockRejectedValueOnce(new Error("connection lost"));
    try {
      const saved = await call("save_speaking_session", session());
      expect(saved).toMatchObject({ status: "saved", correctionsSaved: 5, weakSounds: ["/p/ vs /b/"] });
      expect(saved.cardsForReview).toHaveLength(3);
    } finally {
      log.mockRestore();
    }
    expect(await errorsOfP()).toBe(1);
  });

  it("marks the corrections it made cards of as saved", async () => {
    const fix = (n: number) => ({ ...correction(n, "high"), errorType: "grammar" as const, severity: "high" as const });
    const { corrections } = await saveSpeakingSessionForUser({
      userId: DEMO_USER.id,
      personaId: "casual_friend",
      mode: "text",
      accent: "US",
      transcript: "User: hi",
      durationSec: 60,
      summaryAr: "تمام",
      estimatedBand: 6,
      cefrEstimate: "B2",
      corrections: [fix(1), fix(2)],
      detectedWeakSounds: [],
      cards: [correctionCard(fix(1))],
    });
    expect(corrections.map((item) => item.savedToFsrs)).toEqual([true, false]);
  });

  it("counts a mistake or sound reported twice once, the mistake as its most serious report", async () => {
    const sound = (name: string) => ({ sound: name, exampleWord: "asked", tipAr: "انطق آخر الكلمة." });
    const saved = await call(
      "save_speaking_session",
      session({
        corrections: [correction(1, "low"), correction(2, "medium"), correction(3, "medium"), correction(4, "medium"), correction(1, "high")],
        weakSounds: [sound("Dropped endings"), sound("dropped endings")],
      }),
    );
    expect(saved).toMatchObject({ correctionsSaved: 4, weakSounds: ["dropped endings"] });
    expect(saved.cardsForReview).toEqual(["I am right number 1", "I am right number 2", "I am right number 3"]);
  });

  it("counts no weak sound for a typed chat, and skips corrections that change nothing", async () => {
    const same = { ...correction(1, "high"), correctedSentence: "I wrong number 1" };
    const saved = await call(
      "save_speaking_session",
      session({ spoken: false, corrections: [same, correction(2, "low"), correction(2, "low")] }),
    );
    expect(saved).toMatchObject({ correctionsSaved: 1, weakSounds: [], cardsForReview: ["I am right number 2"] });
    const page = await (await speakingGet(new Request("http://localhost:3000/api/speaking/session"))).json();
    expect(page.sessions[0].mode).toBe("text");
  });

  it("refuses a session without a transcript", async () => {
    expect(await raw("save_speaking_session", session({ transcript: " " }))).toMatchObject({ isError: true });
    expect(await getDb().select().from(schema.speakingSessions)).toHaveLength(0);
  });
});

describe("MCP get_today_plan", () => {
  it("follows the Today page from reviewing to speaking to done", async () => {
    await getDb().delete(schema.fsrsCards);
    expect(await call("get_today_plan")).toMatchObject({ next: "add-lesson", lesson: null });

    await addLesson("Session 1", ["mitigate risk"]);
    await addLesson("Session 2", ["roll out"]);
    const start = await call("get_today_plan");
    expect(start).toMatchObject({
      next: "review",
      lesson: { title: "Session 1", courseTitle: "Plan Course" },
      review: { cardsDue: 4, done: false },
      speak: { done: false },
    });
    // The speaking plan is built on the same lesson.
    expect((await call("get_speaking_plan")).topic).toBe("Session 1");

    const reviewAll = async () => {
      for (const { cardId, reviewCount } of (await call("get_due_reviews")).cards) {
        await call("record_review", { cardId, reviewCount, rating: "easy" });
      }
    };
    await reviewAll();
    const reviewed = await call("get_today_plan");
    expect(reviewed).toMatchObject({ next: "speak", review: { done: true } });

    await call("save_speaking_session", session());
    const spoken = await call("get_today_plan");
    // The mistakes from the conversation became cards: a short review, then the second talk.
    expect(spoken).toMatchObject({ next: "review", speak: { talks: 1, goal: 2, done: false } });
    expect(spoken.minutesToday - reviewed.minutesToday).toBeGreaterThanOrEqual(12);
    expect(spoken.streakDays).toBeGreaterThan(0);

    await reviewAll();
    expect(await call("get_today_plan")).toMatchObject({ next: "speak" });
    await call("save_speaking_session", session({ transcript: "User: the second time", corrections: [] }));
    expect(await call("get_today_plan")).toMatchObject({ next: "done", review: { cardsDue: 0, done: true } });
  });

  /** Moves a card's last review and its due time back, as if the learner came back later. */
  const wait = (minutes: number) =>
    getDb()
      .update(schema.fsrsCards)
      .set({
        due: sql`${schema.fsrsCards.due} - ${minutes} * interval '1 minute'`,
        lastReview: sql`${schema.fsrsCards.lastReview} - ${minutes} * interval '1 minute'`,
      });
  const rateAll = async (rating: string) => {
    for (const { cardId, reviewCount } of (await call("get_due_reviews")).cards) {
      await call("record_review", { cardId, reviewCount, rating });
    }
  };

  it("keeps the lesson until the learner speaks, after its words are remembered twice", async () => {
    await addLesson("Session 1", ["mitigate risk"]);
    await addLesson("Session 2", ["roll out"]);
    await rateAll("good");
    await wait(10);
    await rateAll("good");
    expect(await call("get_today_plan")).toMatchObject({ next: "speak", lesson: { title: "Session 1" } });
  });

  it("goes back to review for a forgotten card, not for one remembered ten minutes ago", async () => {
    await addLesson("Session 1", ["mitigate risk"]);
    await rateAll("good");
    await wait(10);
    expect(await call("get_today_plan")).toMatchObject({ next: "speak", review: { cardsDue: 2, done: true } });
    await rateAll("again");
    await wait(2);
    expect(await call("get_today_plan")).toMatchObject({ next: "review", review: { cardsDue: 2, done: false } });
  });

  it("doesn't send the assistant to listening cards it can't play", async () => {
    await addLesson("Session 1", ["mitigate risk"]);
    await rateAll("easy");
    const [card] = await getDb().select().from(schema.fsrsCards).where(eq(schema.fsrsCards.itemType, "vocab"));
    await getDb().delete(schema.fsrsCards).where(eq(schema.fsrsCards.itemType, "vocab_listen"));
    await getDb().insert(schema.fsrsCards).values({
      id: "listen-1", userId: DEMO_USER.id, itemType: "vocab_listen", itemId: card.itemId, due: new Date(0),
    });
    expect((await call("get_due_reviews")).cards).toEqual([]);
    expect(await call("get_today_plan")).toMatchObject({ next: "speak", review: { cardsDue: 0, done: true } });
    expect(await buildDailyPlan(DEMO_USER)).toMatchObject({ dueCardsCount: 1, secondLookCount: 0 });
  });

  it("counts speaking in the same day as the minutes, whatever zone the device is in", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T21:30:00Z") });
    try {
      await call("save_speaking_session", session());
      expect(await buildDailyPlan(DEMO_USER, "UTC")).toMatchObject({ talksToday: 1 });
      // Past midnight in Cairo, still the same day in UTC.
      vi.setSystemTime(new Date("2026-12-26T22:30:00Z"));
      expect(await buildDailyPlan(DEMO_USER, "UTC")).toMatchObject({ talksToday: 0 });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("finishing a conversation on the Speak page", () => {
  const finish = async (conversationId: string, said: string[], durationSec: number) => {
    const response = await speakingPost(
      new Request("http://localhost:3000/api/speaking/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          conversationId,
          mode: "text",
          durationSec,
          turns: said.map((textEn) => ({ role: "user", textEn })),
        }),
      }),
    );
    expect(response.status).toBe(201);
    return response.json();
  };
  const rows = () => getDb().select().from(schema.speakingSessions);

  it("saves it once, with what was said last, however often it is finished", async () => {
    const id = crypto.randomUUID();
    await finish(id, ["I am agree with you."], 300);
    const last = await finish(id, ["I am agree with you.", "Let us roll it out."], 420);
    const [saved, ...others] = await rows();
    expect(others).toEqual([]);
    expect(saved).toMatchObject({ durationSec: 420, transcript: expect.stringContaining("roll it out") });
    const corrections = await getDb().select().from(schema.speakingCorrections);
    expect(corrections.map((c) => c.id).sort()).toEqual(last.corrections.map((c: { id: string }) => c.id).sort());

    // An earlier save that arrives late takes nothing away from the longer one.
    const late = await finish(id, ["I am agree with you."], 300);
    expect(late.session).toMatchObject({ durationSec: 420, transcript: saved.transcript });
    expect(late.corrections.map((c: { id: string }) => c.id)).toEqual(last.corrections.map((c: { id: string }) => c.id));
    expect(await rows()).toMatchObject([{ durationSec: 420, transcript: saved.transcript }]);
    const kept = await getDb().select().from(schema.speakingCorrections);
    expect(kept.map((c) => c.id).sort()).toEqual(corrections.map((c) => c.id).sort());

    await finish(crypto.randomUUID(), ["Another talk."], 60);
    expect(await rows()).toHaveLength(2);
  });

  it("saves a call of hundreds of turns", async () => {
    await finish(crypto.randomUUID(), Array.from({ length: 300 }, (_, n) => `This is sentence number ${n}.`), 5400);
    expect((await rows())[0].transcript).toContain("sentence number 299");
  });
});
