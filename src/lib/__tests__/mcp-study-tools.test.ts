// @vitest-environment node
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as mcpPost } from "@/app/api/mcp/route";
import { DEMO_USER } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { loadReviewQueue } from "@/lib/fsrs/review-queue";
import { needsTeaching } from "@/lib/fsrs/teach-first";
import { DEFAULT_CEFR_BY_SKILL, sameLevelForAllSkills } from "@/lib/levels";
import { getProgressForUser } from "@/lib/progress/store";
import { addDemoUser } from "./fixtures/demo-user";

/** The course and review tools, called through the MCP endpoint on the demo database. */
vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return { ...actual, after: () => undefined };
});

beforeAll(() => {
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("GEMINI_API_KEY", "");
});
afterAll(() => {
  vi.unstubAllEnvs();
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

describe("MCP add_lesson with ids", () => {
  it("saves in exactly that course and lesson when titles repeat, and refuses one that is gone", async () => {
    const { createCourseForUser } = await import("@/lib/courses/store");
    const titles = { courseTitle: "Twin Course", lessonTitle: "S1" };
    const first = await call("add_lesson", { ...titles, createCourse: true, words: [word("twin one")] });
    const twin = await createCourseForUser(DEMO_USER.id, { title: "Twin Course" });
    const second = await call("add_lesson", { ...titles, courseId: twin.id, words: [word("twin two")] });
    expect(second).toMatchObject({ course: { id: twin.id, created: false }, lesson: { created: true } });
    const ids = { courseId: twin.id, lessonId: second.lesson.id };
    expect(await call("add_lesson", { ...titles, ...ids, words: [word("twin three")] })).toMatchObject({
      course: { id: twin.id },
      lesson: { id: second.lesson.id, created: false },
    });

    for (const wrong of [{ lessonId: "gone" }, { courseId: "gone" }, { ...ids, courseId: first.course.id }]) {
      const refused = await raw("add_lesson", { ...titles, createCourse: true, ...wrong, words: [word("twin lost")] });
      expect(refused).toMatchObject({ isError: true });
    }
  });
});

describe("an item another call saved first", () => {
  it("is linked, without a struggle or a second rule", async () => {
    const { importForUser } = await import("@/lib/courses/import");
    const { course, lesson } = await call("add_lesson", {
      courseTitle: "Race Course",
      createCourse: true,
      lessonTitle: "S1",
      words: [word("race condition")],
    });
    const before = await cardsFor("race condition");
    // Both calls were checked before either one saved, so neither has an existingId.
    const save = () =>
      importForUser(
        DEMO_USER.id,
        {
          title: "S1",
          destination: { type: "course", courseId: course.id, lessonId: lesson.id },
          words: [word("race condition")],
          grammar: [],
        },
        { repeatable: true },
      );
    await save();
    const after = await cardsFor("race condition");
    expect(after.item.lookupStruggleCount).toBe(before.item.lookupStruggleCount);
    expect(after.cards).toEqual(before.cards);

    const { addGrammarForUser } = await import("@/lib/courses/store");
    const input = { title: "Mixed conditionals", explanation: "شرح", examples: [] };
    const options = { skipEmbedding: true, repeatable: true };
    const first = await addGrammarForUser(DEMO_USER.id, lesson.id, input, options);
    const second = await addGrammarForUser(DEMO_USER.id, lesson.id, { ...input, title: "mixed  Conditionals" }, options);
    expect(first.created).toBe(true);
    expect(second).toMatchObject({ created: false, note: { id: first.note.id } });
    const cards = await getDb().select().from(schema.fsrsCards).where(eq(schema.fsrsCards.itemId, first.note.id));
    expect(cards).toHaveLength(1);
  });

  it("keeps a rule whose title is only small words, and links the one saved by hand", async () => {
    const { addGrammarForUser } = await import("@/lib/courses/store");
    await addGrammarForUser(DEMO_USER.id, null, { title: "at / by", explanation: "شرح قديم", examples: [] });
    const added = await call("add_lesson", {
      courseTitle: "Prepositions",
      createCourse: true,
      lessonTitle: "S1",
      grammar: [rule("in / on"), rule("At / by")],
    });
    expect(added).toMatchObject({ grammarAdded: 1, alreadyInReview: 1 });
  });

  it("keeps different rules that share a heading, and counts a repeated one as saved", async () => {
    const add = (lessonTitle: string, ...explanations: string[]) =>
      call("add_lesson", {
        courseTitle: "Headings",
        createCourse: true,
        lessonTitle,
        grammar: explanations.map((explanationAr) => ({ ...rule("Grammar focus"), explanationAr })),
      });
    expect(await add("S1", "أول قاعدة", "قاعدة كمان")).toMatchObject({ grammarAdded: 2 });
    expect(await add("S2", "تاني قاعدة")).toMatchObject({ grammarAdded: 1 });
    expect(await add("S2", "تاني قاعدة")).toMatchObject({ grammarAdded: 0, alreadyInReview: 1 });
  });
});

describe("MCP reviews", () => {
  it("gives new cards in the app's order, from every course, with the learner's level", async () => {
    const add = (courseTitle: string, terms: string[]) =>
      call("add_lesson", { courseTitle, createCourse: true, lessonTitle: "Session 1", words: terms.map(word) });
    await add("Big Course", Array.from({ length: 16 }, (_, i) => `big term ${i}`));
    await add("Later Course", ["later term 0", "later term 1"]);
    const setLevels = (cefrBySkill: typeof schema.userProfile.$inferInsert.cefrBySkill) =>
      getDb()
        .insert(schema.userProfile)
        .values({ id: crypto.randomUUID(), userId: DEMO_USER.id, cefrBySkill })
        .onConflictDoUpdate({ target: schema.userProfile.userId, set: { cefrBySkill } });

    await setLevels({ ...DEFAULT_CEFR_BY_SKILL });
    expect((await call("get_due_reviews")).learnerLevel).toBeNull();
    await setLevels(sameLevelForAllSkills("B1"));
    const due = await call("get_due_reviews", { limit: 50 });
    expect(due.learnerLevel).toBe("B1");

    const app = await loadReviewQueue(DEMO_USER.id, { timeZone: "Africa/Cairo", skipListening: true });
    const ids = due.cards.map((card: { cardId: string }) => card.cardId);
    expect(ids).toEqual(app?.dueCards.map(({ card }) => card.id).slice(0, 50));
    const terms = due.cards.map((card: { term?: string }) => card.term);
    expect(terms).toEqual(expect.arrayContaining(["big term 0", "later term 0"]));
    expect(terms).not.toContain("big term 15");
  });

  it("gives a lesson's due cards and records each answer once", async () => {
    const { lesson } = await call("add_lesson", {
      courseTitle: "Review Course",
      createCourse: true,
      lessonTitle: "Session 1",
      words: [word("touch base")],
    });
    const due = await call("get_due_reviews", { lessonId: lesson.id });
    expect(due).toMatchObject({ totalDue: 1, cards: [{ kind: "vocab", term: "touch base", reviewCount: 0, teachFirst: true }] });
    const { cardId } = due.cards[0];

    const recorded = await call("record_review", { cardId, reviewCount: 0, rating: "good" });
    expect(recorded.status).toBe("recorded");
    expect(new Date(recorded.nextReviewDue).getTime()).toBeGreaterThan(Date.now());

    const practiced = await loadReviewQueue(DEMO_USER.id, { timeZone: "UTC", lessonId: lesson.id, includeAll: true });
    expect(practiced?.dueCards.map(({ card }) => needsTeaching(card))).toEqual([false]);

    // Asked again too early: the card is left alone.
    expect(await call("record_review", { cardId, reviewCount: 1, rating: "good" })).toMatchObject({
      status: "not_recorded",
      reason: "This card isn't due yet.",
    });
    // A repeated call must not rate the card a second time, even once it is due again.
    await getDb().update(schema.fsrsCards).set({ due: new Date(0) }).where(eq(schema.fsrsCards.id, cardId));
    const repeated = await call("record_review", { cardId, reviewCount: 0, rating: "good" });
    expect(repeated).toMatchObject({ status: "not_recorded", nextReviewDue: new Date(0).toISOString() });
    const logs = await getDb().select().from(schema.reviewLogs).where(eq(schema.reviewLogs.cardId, cardId));
    expect(logs).toHaveLength(1);
  });

  it("lets a forgotten card be asked again in the same session, until it is remembered", async () => {
    const { lesson } = await call("add_lesson", {
      courseTitle: "Forgotten Course",
      createCourse: true,
      lessonTitle: "Session 1",
      words: [word("slip my mind")],
    });
    const { cardId } = (await call("get_due_reviews", { lessonId: lesson.id })).cards[0];
    const rate = (reviewCount: number, rating: string) => call("record_review", { cardId, reviewCount, rating });

    const forgotten = await rate(0, "again");
    expect(forgotten).toMatchObject({ status: "recorded", askAgain: { cardId, reviewCount: 1 } });
    // Asked twice because the first answer was lost: not rated again, but still told to ask again.
    expect(await rate(0, "again")).toMatchObject({ status: "not_recorded", askAgain: { cardId, reviewCount: 1 } });
    // Its next review is a minute away, but the second try counts now, and only once.
    expect(new Date(forgotten.nextReviewDue).getTime()).toBeGreaterThan(Date.now());
    const remembered = await rate(1, "good");
    expect(remembered).toMatchObject({ status: "recorded" });
    expect(remembered).not.toHaveProperty("askAgain");
    // A word just forgotten comes back in ten minutes, not the next day.
    const waitMs = new Date(remembered.nextReviewDue).getTime() - Date.now();
    expect(waitMs).toBeLessThan(11 * 60_000);
    expect(await rate(1, "good")).toMatchObject({ status: "not_recorded" });
    expect(await rate(2, "good")).toMatchObject({ status: "not_recorded", reason: "This card isn't due yet." });
  });

  it("leaves listening cards out unless the chat can play them", async () => {
    const { lesson } = await call("add_lesson", {
      courseTitle: "Listening Course",
      createCourse: true,
      lessonTitle: "S1",
      words: [word("sound check")],
    });
    const { cards } = await cardsFor("sound check");
    await getDb().insert(schema.fsrsCards).values({ ...cards[0]!, id: "listen-card", itemType: "vocab_listen", due: new Date("2026-01-01") });
    const kinds = async (args = {}) =>
      (await call("get_due_reviews", { lessonId: lesson.id, ...args })).cards.map((c: { kind: string }) => c.kind);
    expect(await kinds({ limit: 1 })).toEqual(["vocab"]);
    expect((await kinds({ includeListening: true })).sort()).toEqual(["vocab", "vocab_listen"]);
  });

  it("adds recall cards only when the saved card has graduated", async () => {
    const { siblingInsertStatements } = await import("@/lib/fsrs/siblings-db");
    await call("add_lesson", { courseTitle: "Siblings", createCourse: true, lessonTitle: "S1", words: [word("graduate")] });
    const { item, cards } = await cardsFor("graduate");
    const run = () =>
      getDb().batch([...siblingInsertStatements(getDb(), { userId: DEMO_USER.id, itemId: item.id }, new Date())]);
    await run();
    expect((await cardsFor("graduate")).cards).toHaveLength(1);
    await getDb().update(schema.fsrsCards).set({ state: 2 }).where(eq(schema.fsrsCards.id, cards[0]!.id));
    await run();
    expect((await cardsFor("graduate")).cards.length).toBeGreaterThan(1);
  });

  it("explains an unknown card, lesson or course", async () => {
    expect(await raw("record_review", { cardId: "missing", reviewCount: 0, rating: "good" })).toMatchObject({ isError: true });
    expect(await raw("get_due_reviews", { courseId: "missing" })).toMatchObject({ isError: true });
    const other = { createCourse: true, lessonTitle: "S1", words: [word("scope one")] };
    const { lesson } = await call("add_lesson", { ...other, courseTitle: "Scope A" });
    const { course } = await call("add_lesson", { ...other, courseTitle: "Scope B" });
    expect(await raw("get_due_reviews", { courseId: course.id, lessonId: lesson.id })).toMatchObject({ isError: true });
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

describe("the lesson quiz", () => {
  it("is ready once every word was met, counts as study time, and brings what was missed closer", async () => {
    const terms = ["quiz one", "quiz two", "quiz three"];
    const { lesson } = await call("add_lesson", {
      courseTitle: "Quiz Course", createCourse: true, lessonTitle: "Session 1", words: terms.map(word),
    });
    const summary = async () =>
      (await call("list_courses")).courses.flatMap((course: { lessons: { id: string }[] }) => course.lessons)
        .find(({ id }: { id: string }) => id === lesson.id);
    const quizOnToday = async () => (await call("get_today_plan")).quiz;
    expect(await summary()).toMatchObject({ newCount: 3, lastQuiz: null });
    expect(await quizOnToday()).toBeNull();

    // Met and remembered: the next review is 10 days away.
    const db = getDb();
    const inTenDays = new Date(Date.now() + 10 * 86_400_000);
    const items = await Promise.all(terms.map(async (term) => (await cardsFor(term)).item));
    await db
      .update(schema.fsrsCards)
      .set({ state: 2, reps: 3, due: inTenDays, lastReview: new Date() })
      .where(inArray(schema.fsrsCards.itemId, items.map(({ id }) => id)));
    expect(await quizOnToday()).toEqual({ lessonId: lesson.id, lessonTitle: "Session 1", done: false });

    const before = (await getProgressForUser(DEMO_USER)).today;
    const quiz = {
      lessonId: lesson.id, correct: 2, total: 3, durationMinutes: 2,
      missed: [{ itemType: "vocab", itemId: items[0]!.id }, { itemType: "vocab", itemId: "someone-elses" }],
    };
    expect(await call("save_lesson_quiz", quiz)).toEqual({ status: "saved" });
    const daysLeft = async (term: string) =>
      ((await cardsFor(term)).cards[0]!.due.getTime() - Date.now()) / 86_400_000;
    expect(await daysLeft("quiz one")).toBeCloseTo(4, 1);
    expect(await daysLeft("quiz two")).toBeCloseTo(10, 1);

    // Sent twice: saved once, and the card doesn't move again.
    expect(await call("save_lesson_quiz", quiz)).toEqual({ status: "already_saved" });
    expect(await daysLeft("quiz one")).toBeCloseTo(4, 1);

    const withId = { ...quiz, quizId: "attempt-1" };
    expect(await call("save_lesson_quiz", withId)).toEqual({ status: "saved" });
    expect(await call("save_lesson_quiz", withId)).toEqual({ status: "already_saved" });
    expect((await raw("save_lesson_quiz", { ...withId, correct: 1 })).content[0].text).toContain("new one for each quiz");
    expect(JSON.stringify(await raw("save_lesson_quiz", { ...quiz, correct: 4 }))).toContain("correct can't be more than total");
    await db.delete(schema.lessonQuizzes).where(inArray(schema.lessonQuizzes.lessonId, [lesson.id]));
    await call("save_lesson_quiz", quiz);

    expect(await summary()).toMatchObject({ newCount: 0, lastQuiz: { correct: 2, total: 3 } });
    expect(await quizOnToday()).toMatchObject({ lessonId: lesson.id, done: true });
    const after = (await getProgressForUser(DEMO_USER)).today;
    expect(after.minutes - before.minutes).toBeCloseTo(2, 1);
    expect(after.quizMinutes).toBe(2);
  });

  it("is not offered for a lesson with too few words to ask about", async () => {
    const { lesson } = await call("add_lesson", {
      courseTitle: "Thin Course", createCourse: true, lessonTitle: "Thin", words: ["thin one", "thin two", "thin three"].map(word),
    });
    const db = getDb();
    await db.delete(schema.lessonQuizzes).where(eq(schema.lessonQuizzes.userId, DEMO_USER.id));
    const { item } = await cardsFor("thin three");
    await db.update(schema.vocabItems).set({ type: "correction" }).where(eq(schema.vocabItems.id, item.id));
    const items = await db.select().from(schema.lessonItems).where(eq(schema.lessonItems.lessonId, lesson.id));
    await db.update(schema.fsrsCards).set({ state: 2, reps: 1 }).where(inArray(schema.fsrsCards.itemId, items.map(({ itemId }) => itemId)));
    expect((await call("get_today_plan")).quiz?.lessonId).not.toBe(lesson.id);
    await db.update(schema.vocabItems).set({ type: "word" }).where(eq(schema.vocabItems.id, item.id));
    // The other quizzed lesson comes first, so take it out of the way.
    const quiz = (await call("get_today_plan")).quiz;
    if (quiz.lessonId !== lesson.id) await db.delete(schema.courseLessons).where(eq(schema.courseLessons.id, quiz.lessonId));
    expect((await call("get_today_plan")).quiz).toMatchObject({ lessonId: lesson.id, done: false });
  });

  it("refuses another learner's lesson", async () => {
    await addDemoUser("quiz-owner");
    const db = getDb();
    await db.insert(schema.courses).values({ id: "quiz-c", userId: "quiz-owner", title: "Theirs" });
    await db
      .insert(schema.courseLessons)
      .values({ id: "quiz-l", courseId: "quiz-c", userId: "quiz-owner", title: "Theirs", position: 1 });
    const quiz = { lessonId: "quiz-l", correct: 1, total: 3, durationMinutes: 1 };
    expect((await raw("save_lesson_quiz", quiz)).isError).toBe(true);
    const saved = await db.select().from(schema.lessonQuizzes).where(eq(schema.lessonQuizzes.lessonId, "quiz-l"));
    expect(saved).toEqual([]);
  });
});
