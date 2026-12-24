// @vitest-environment node
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as mcpPost } from "@/app/api/mcp/route";
import { GET as speakingGet } from "@/app/api/speaking/session/route";
import { DEMO_USER } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { coachPlanInstructions } from "@/lib/speaking/practice-plan";

/** A speaking practice held in an assistant: its plan and saving it, through the MCP endpoint. */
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
  it("uses the last lesson, and moves words the learner already said to the back", async () => {
    await addLesson("Old lesson", ["old word"]);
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
    expect(after.mistakes.map((m: { userSentence: string }) => m.userSentence)).toEqual([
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

  it("saves a repeated call once, and only adds the cards that are missing", async () => {
    await call("save_speaking_session", session());
    const [lost, ...kept] = await correctionItems();
    await getDb().delete(schema.vocabItems).where(eq(schema.vocabItems.id, lost!.id));

    const again = await call("save_speaking_session", session());
    expect(again).toMatchObject({ status: "already_saved", correctionsSaved: 5, cardsForReview: [lost!.term] });
    expect(await getDb().select().from(schema.speakingSessions)).toHaveLength(1);
    expect(await getDb().select().from(schema.speakingCorrections)).toHaveLength(5);
    const items = await correctionItems();
    expect(items).toHaveLength(3);
    for (const item of kept) {
      expect(items.find((i) => i.id === item.id)?.lookupStruggleCount).toBe(item.lookupStruggleCount);
    }
    const [sound] = await getDb()
      .select()
      .from(schema.pronunciationWeaknesses)
      .where(eq(schema.pronunciationWeaknesses.phonemeOrPattern, "/p/ vs /b/"));
    expect(sound?.errorCount).toBe(1);
  });

  it("saves the session once when the same call arrives twice together", async () => {
    await Promise.all([call("save_speaking_session", session()), call("save_speaking_session", session())]);
    expect(await getDb().select().from(schema.speakingSessions)).toHaveLength(1);
    expect(await getDb().select().from(schema.speakingCorrections)).toHaveLength(5);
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
