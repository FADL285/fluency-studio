// @vitest-environment node
import { and, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { POST as mcpPost } from "@/app/api/mcp/route";
import { DEMO_USER } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";

/** The course and review tools, called through the MCP endpoint on the demo database. */
vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return { ...actual, after: () => undefined };
});

const post = async (method: string, params: unknown) => {
  const response = await mcpPost(
    new Request("http://localhost:3000/api/mcp", {
      method: "POST",
      headers: {
        "x-demo-mcp": "1",
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  return (await response.json()).result;
};
const raw = (name: string, args: unknown = {}) => post("tools/call", { name, arguments: args });
const call = async (name: string, args: unknown = {}) => {
  const result = await raw(name, args);
  expect(result.isError, result.content[0].text).toBeFalsy();
  return JSON.parse(result.content[0].text);
};

const word = (term: string) => ({ term, meaningAr: `معنى ${term}`, exampleEn: `We say ${term} at work.` });
const rule = (title: string) => ({ title, explanationAr: "شرح القاعدة", examples: ["If it rains, I'll stay."] });
const cardsFor = async (term: string) => {
  const db = getDb();
  const items = await db
    .select()
    .from(schema.vocabItems)
    .where(and(eq(schema.vocabItems.userId, DEMO_USER.id), eq(schema.vocabItems.term, term)));
  expect(items).toHaveLength(1);
  const cards = await db.select().from(schema.fsrsCards).where(eq(schema.fsrsCards.itemId, items[0]!.id));
  return { item: items[0]!, cards };
};

describe("MCP add_lesson", () => {
  it("creates the course and lesson, and the words and rules enter review", async () => {
    const added = await call("add_lesson", {
      courseTitle: "Grok Course",
      createCourse: true,
      provider: "Academy",
      lessonTitle: "Session 1",
      words: [word("mitigate risk"), word("trade-off")],
      grammar: [rule("First conditional"), rule("The first conditional")],
    });
    expect(added).toMatchObject({
      status: "saved",
      course: { title: "Grok Course", created: true },
      lesson: { title: "Session 1", created: true },
      wordsAdded: 2,
      grammarAdded: 1,
    });
    expect((await cardsFor("mitigate risk")).cards).toHaveLength(1);

    const { courses } = await call("list_courses");
    expect(courses.find((c: { title: string }) => c.title === "Grok Course")).toMatchObject({
      provider: "Academy",
      lessons: [{ id: added.lesson.id, title: "Session 1", wordCount: 2, grammarCount: 1, dueCount: 3 }],
    });
    const lesson = await call("get_lesson", { lessonId: added.lesson.id });
    expect(lesson.words.map((w: { term: string }) => w.term).sort()).toEqual(["mitigate risk", "trade-off"]);
    expect(lesson.words[0].contexts).toHaveLength(1);
    expect(lesson.grammar).toMatchObject([{ title: "First conditional", examples: ["If it rains, I'll stay."] }]);
  });

  it("changes nothing when repeated, and doesn't count the words as struggles", async () => {
    const lesson = {
      courseTitle: "Repeat Course",
      createCourse: true,
      lessonTitle: "Session 1",
      words: [word("hit a snag")],
      grammar: [rule("Second conditional")],
    };
    const first = await call("add_lesson", lesson);
    const before = await cardsFor("hit a snag");
    const again = await call("add_lesson", { ...lesson, courseTitle: " repeat  course", lessonTitle: "SESSION 1" });
    expect(again).toMatchObject({
      course: { id: first.course.id, created: false },
      lesson: { id: first.lesson.id, created: false },
      wordsAdded: 0,
      grammarAdded: 0,
      alreadyInReview: 2,
    });
    const after = await cardsFor("hit a snag");
    expect(after.item.lookupStruggleCount).toBe(before.item.lookupStruggleCount);
    expect(after.cards).toEqual(before.cards);
  });

  it("makes one course and numbers the lessons when several are added at once", async () => {
    const results = await Promise.all(
      ["A", "B", "C", "A"].map((title) =>
        call("add_lesson", {
          courseTitle: "Parallel Course",
          createCourse: true,
          lessonTitle: title,
          words: [word(`parallel ${title.toLowerCase()}`)],
        }),
      ),
    );
    expect(new Set(results.map((r) => r.course.id)).size).toBe(1);
    expect(new Set(results.map((r) => r.lesson.id)).size).toBe(3);
    const lessons = await getDb()
      .select()
      .from(schema.courseLessons)
      .where(eq(schema.courseLessons.courseId, results[0]!.course.id));
    expect(lessons.map((l) => l.position).sort()).toEqual([1, 2, 3]);
  });

  it("asks before starting a course the learner doesn't have, and refuses an empty lesson", async () => {
    const missing = await raw("add_lesson", { courseTitle: "Typo", lessonTitle: "S1", words: [word("typo word")] });
    expect(missing).toMatchObject({ isError: true });
    expect(missing.content[0].text).toContain("createCourse");
    expect(await raw("add_lesson", { courseTitle: "Typo", createCourse: true, lessonTitle: "S1" })).toMatchObject({
      isError: true,
    });
    const { courses } = await call("list_courses");
    expect(courses.some((c: { title: string }) => c.title === "Typo")).toBe(false);
  });
});

describe("MCP reviews", () => {
  it("gives a lesson's due cards and records each answer once", async () => {
    const { lesson } = await call("add_lesson", {
      courseTitle: "Review Course",
      createCourse: true,
      lessonTitle: "Session 1",
      words: [word("touch base")],
    });
    const due = await call("get_due_reviews", { lessonId: lesson.id });
    expect(due).toMatchObject({ totalDue: 1, cards: [{ kind: "vocab", term: "touch base", isNew: true }] });
    const { cardId } = due.cards[0];

    const recorded = await call("record_review", { cardId, rating: "good" });
    expect(recorded.status).toBe("recorded");
    expect(new Date(recorded.nextReviewDue).getTime()).toBeGreaterThan(Date.now());

    // A repeated call must not rate the card a second time.
    const repeated = await call("record_review", { cardId, rating: "again" });
    expect(repeated.reason).toContain("isn't due yet");
    expect(repeated).toMatchObject({ status: "not_recorded", nextReviewDue: recorded.nextReviewDue });
    const logs = await getDb().select().from(schema.reviewLogs).where(eq(schema.reviewLogs.cardId, cardId));
    expect(logs).toHaveLength(1);
    expect((await call("get_due_reviews", { lessonId: lesson.id })).cards).toEqual([]);
  });

  it("explains an unknown card, lesson or course", async () => {
    expect(await raw("record_review", { cardId: "missing", rating: "good" })).toMatchObject({ isError: true });
    expect(await raw("get_due_reviews", { courseId: "missing" })).toMatchObject({ isError: true });
    expect(await raw("get_lesson", { lessonId: "missing" })).toMatchObject({ isError: true });
  });

  it("marks which tools only read", async () => {
    const { tools } = await post("tools/list", {});
    const readOnly = Object.fromEntries(
      tools.map((t: { name: string; annotations?: { readOnlyHint?: boolean } }) => [t.name, t.annotations?.readOnlyHint]),
    );
    expect(readOnly).toMatchObject({
      list_courses: true,
      get_lesson: true,
      get_due_reviews: true,
      add_lesson: false,
      record_review: false,
    });
  });
});
