import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import { getDb, schema } from "@/lib/db";
import { loadReviewQueue } from "@/lib/fsrs/review-queue";
import { saveBenchmarkForUser } from "@/lib/ielts/store";
import { computeOverallCefr, sameLevelForAllSkills } from "@/lib/levels";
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

beforeEach(async () => {
  vi.stubEnv("DATABASE_URL", "");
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
  expect(computeOverallCefr(row.cefrBySkill)).toBe("C1");
  expect(row.cefrBySkill.speaking).toBe("C1");
});
