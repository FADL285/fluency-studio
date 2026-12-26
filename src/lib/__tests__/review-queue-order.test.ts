import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getDb, schema } from "@/lib/db";
import { getCourseHomeForUser } from "@/lib/courses/store";
import * as order from "@/lib/fsrs/new-card-order";
import { loadReviewQueue } from "@/lib/fsrs/review-queue";
import { POST as submitBenchmark } from "@/app/api/benchmarks/route";
import { saveBenchmarkForUser } from "@/lib/ielts/store";
import { DEFAULT_CEFR_BY_SKILL, knownLevel, sameLevelForAllSkills } from "@/lib/levels";
import type { CefrLevel } from "@/lib/types/domain";
import { addDemoUser } from "./fixtures/demo-user";

const HOUR = 3_600_000;
let userId: string;
let clock: number;

/** Saves a word with a new card; words saved first are due first. */
async function addWord(term: string, cefrLevel: CefrLevel, lessonId?: string) {
  const db = getDb();
  const id = `${userId}-${term}`;
  clock += 1000;
  await db.insert(schema.vocabItems).values({
    id, userId, term, normalizedLemma: term, primaryMeaningAr: "كلمة", cefrLevel,
  });
  await db.insert(schema.fsrsCards).values({
    id: `card-${id}`, userId, itemType: "vocab", itemId: id, due: new Date(clock),
  });
  if (lessonId) {
    await db.insert(schema.lessonItems).values({ id: `link-${id}`, lessonId, userId, itemType: "vocab", itemId: id });
  }
}

async function addCourse(name: string, lessons: number) {
  const db = getDb();
  const courseId = `${userId}-${name}`;
  await db.insert(schema.courses).values({ id: courseId, userId, title: name });
  const ids = Array.from({ length: lessons }, (_, i) => `${courseId}-${i + 1}`);
  await db.insert(schema.courseLessons).values(
    ids.map((id, i) => ({ id, courseId, userId, title: id, position: i + 1 })),
  );
  return ids;
}

const terms = async () => {
  const queue = await loadReviewQueue(userId, { timeZone: "Africa/Cairo" });
  return queue?.dueCards.map(({ vocab }) => vocab?.term);
};

afterEach(() => vi.useRealTimers());

beforeEach(async () => {
  vi.stubEnv("DATABASE_URL", "");
  // Courses take turns by day. On this one the turn is the first course's, by id.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-27T12:00:00Z") });
  userId = await addDemoUser(`order-${crypto.randomUUID()}`);
  clock = Date.now() - HOUR;
  await getDb().insert(schema.userProfile).values({
    id: userId, userId, cefrBySkill: sameLevelForAllSkills("B1"),
  });
});

it("splits today's new cards equally between the courses, then takes other words by level", async () => {
  await addWord("chaotic", "C1");
  await addWord("cosy", "B1");
  const [work] = await addCourse("business", 1);
  const [first, second] = await addCourse("level-9", 2);
  for (let i = 0; i < 9; i += 1) await addWord(`work-${i}`, "C1", work);
  await addWord("later-lesson", "B1", second);
  for (let i = 0; i < 3; i += 1) await addWord(`session-${i}`, "B2", first);

  const today = await terms();
  expect(today).toHaveLength(15);
  expect(today?.slice(0, 8).filter((term) => term?.startsWith("work"))).toHaveLength(4);
  expect(today?.filter((term) => /session|later/.test(term ?? ""))).toEqual([
    "session-0", "session-1", "session-2", "later-lesson",
  ]);
  expect(today?.slice(-2)).toEqual(["cosy", "chaotic"]);
});

it("keeps a started card on its own schedule, before any new card", async () => {
  await addWord("started", "C2");
  const [lesson] = await addCourse("level-9", 1);
  await addWord("fresh", "B1", lesson);
  await getDb()
    .update(schema.fsrsCards)
    .set({ state: 2, reps: 2, stability: 3, difficulty: 5, lastReview: new Date(clock - 72 * HOUR) })
    .where(eq(schema.fsrsCards.itemId, `${userId}-started`));
  expect(await terms()).toEqual(["started", "fresh"]);
});

it("makes up for cards already started from one course today", async () => {
  const [work] = await addCourse("business", 1);
  const [lesson] = await addCourse("level-9", 1);
  for (let i = 0; i < 4; i += 1) await addWord(`work-${i}`, "C1", work);
  for (let i = 0; i < 4; i += 1) await addWord(`session-${i}`, "B1", lesson);
  const now = new Date();
  for (const term of ["session-0", "session-1"]) {
    const cardId = `card-${userId}-${term}`;
    await getDb().insert(schema.reviewLogs).values({
      id: `log-${cardId}`, cardId, userId, rating: 3, state: 0, due: now, stability: 0, difficulty: 0, reviewedAt: now,
    });
    await getDb()
      .update(schema.fsrsCards)
      .set({ state: 2, due: new Date(now.getTime() + 72 * HOUR) })
      .where(eq(schema.fsrsCards.id, cardId));
  }
  const waiting = await terms();
  expect(waiting?.slice(0, 2)).toEqual(["work-0", "work-1"]);
  expect(waiting?.slice(2, 4).sort()).toEqual(["session-2", "work-2"]);
});

it("follows the reviewed course's lessons when a word is in another course too", async () => {
  const [first, second] = await addCourse("a-course", 2);
  await addWord("lesson-two", "B1", second);
  await addWord("shared", "B1", first);
  const [other] = await addCourse("z-course", 1);
  await getDb().insert(schema.lessonItems).values({
    id: `other-${userId}`, lessonId: other, userId, itemType: "vocab", itemId: `${userId}-shared`,
  });
  const queue = await loadReviewQueue(userId, { timeZone: "Africa/Cairo", courseId: `${userId}-a-course` });
  expect(queue?.dueCards.map(({ vocab }) => vocab?.term)).toEqual(["shared", "lesson-two"]);
});

it("keeps a started word with the same course when another of its courses is used later in the day", async () => {
  const [a] = await addCourse("a-course", 1);
  const [b] = await addCourse("b-course", 1);
  await getDb().update(schema.courses).set({ createdAt: new Date(0) }).where(eq(schema.courses.id, `${userId}-a-course`));
  for (const n of [1, 2]) {
    await addWord(`a-${n}`, "B1", a);
    await addWord(`b-${n}`, "B1", b);
    await addWord(`shared-${n}`, "B1", a);
    const cardId = `card-${userId}-shared-${n}`;
    const now = new Date();
    await getDb().insert(schema.lessonItems).values({
      id: `both-${userId}-${n}`, lessonId: b, userId, itemType: "vocab", itemId: `${userId}-shared-${n}`,
    });
    await getDb().insert(schema.reviewLogs).values({
      id: `log-${cardId}`, cardId, userId, rating: 3, state: 0, due: now, stability: 0, difficulty: 0, reviewedAt: now,
    });
    await getDb().update(schema.fsrsCards).set({ state: 2, due: new Date(now.getTime() + 72 * HOUR) })
      .where(eq(schema.fsrsCards.id, cardId));
  }
  const before = await terms();
  expect(before?.slice(0, 2)).toEqual(["b-1", "b-2"]);
  await getDb().update(schema.courses).set({ updatedAt: new Date(Date.now() + HOUR) })
    .where(eq(schema.courses.id, `${userId}-b-course`));
  expect(await terms()).toEqual(before);
});

it("still loads the cards when they cannot be put in order", async () => {
  await addWord("started", "B1");
  await addWord("one", "C2");
  await addWord("two", "B1");
  const spy = vi.spyOn(order, "orderNewCards").mockImplementation(() => {
    throw new Error("ordering failed");
  });
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  expect(await terms()).toEqual(["started", "one", "two"]);
  expect(log).toHaveBeenCalled();
  spy.mockRestore();
  log.mockRestore();
});

it("sets the level from a test taken before the profile exists", async () => {
  await getDb().delete(schema.userProfile).where(eq(schema.userProfile.userId, userId));
  await saveBenchmarkForUser(userId, {
    source: "placement", title: "Placement", overallScore100: 45, cefrLevel: "B1", ieltsEquiv: 4.5,
    skillScores: { reading: 45, listening: 44, writing: 42 },
  });
  const [row] = await getDb().select().from(schema.userProfile).where(eq(schema.userProfile.userId, userId));
  expect(row.cefrBySkill).toEqual(sameLevelForAllSkills("B1"));
});

it("sets the level from the quick test, speaking included", async () => {
  await saveBenchmarkForUser(userId, {
    source: "built_in_efset_quick",
    title: "Quick check",
    overallScore100: 65,
    cefrLevel: "C1",
    ieltsEquiv: 7.5,
    skillScores: { reading: 66, listening: 64, writing: 62 },
  });
  const [row] = await getDb().select().from(schema.userProfile).where(eq(schema.userProfile.userId, userId));
  expect(knownLevel(row.cefrBySkill)).toBe("C1");
  expect(row.cefrBySkill.speaking).toBe("C1");
});

it("counts the level as set when a test finds the same levels as the starting guess", async () => {
  await getDb().delete(schema.userProfile).where(eq(schema.userProfile.userId, userId));
  await saveBenchmarkForUser(userId, {
    source: "placement", title: "Placement", overallScore100: 48, cefrLevel: "B1", ieltsEquiv: 5,
    skillScores: { reading: 55, listening: 55, writing: 45 },
  });
  const [row] = await getDb().select().from(schema.userProfile).where(eq(schema.userProfile.userId, userId));
  expect(row.cefrBySkill).toMatchObject(DEFAULT_CEFR_BY_SKILL);
  expect(knownLevel(row.cefrBySkill)).toBe("B1");
});

it.each([{}, { "pl-3": " ", "pl-4": "none" }, { "pl-3": 99 }])(
  "refuses a test without any real answer, so the level isn't reset: %j",
  async (answers) => {
  const response = await submitBenchmark(
    new Request("http://localhost:3000/api/benchmarks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "built_in_efset_quick", answers, writingSample: "I work in Cairo." }),
    }),
  );
  expect(await response.json()).toEqual({ error: "Answer at least one question first." });
  },
);

it("keeps the order of the other cards when listening cards are left out", async () => {
  const [a] = await addCourse("a-course", 1);
  const [b] = await addCourse("b-course", 1);
  await addWord("a-heard", "B1", a);
  await getDb().update(schema.fsrsCards).set({ itemType: "vocab_listen" })
    .where(eq(schema.fsrsCards.itemId, `${userId}-a-heard`));
  await addWord("a-read", "B1", a);
  await addWord("b-read", "B1", b);
  expect(await terms()).toEqual(["a-heard", "b-read", "a-read"]);
  const spoken = await loadReviewQueue(userId, { timeZone: "Africa/Cairo", skipListening: true });
  expect(spoken?.dueCards.map(({ vocab }) => vocab?.term)).toEqual(["b-read", "a-read"]);
});

it("shows a lesson whose words the queue starts, when a word is in two courses", async () => {
  const [a] = await addCourse("a-course", 1);
  const [b] = await addCourse("b-course", 1);
  await getDb().update(schema.courses).set({ createdAt: new Date(0) }).where(eq(schema.courses.id, `${userId}-b-course`));
  // The word belongs to the older course, though the turn goes to the first one by id.
  await addWord("shared", "B1", a);
  await getDb().insert(schema.lessonItems).values({
    id: `${userId}-again`, lessonId: b, userId, itemType: "vocab", itemId: `${userId}-shared`,
  });
  const home = await getCourseHomeForUser(userId);
  expect(home.continueLesson?.lessonId).toBe(b);
});
