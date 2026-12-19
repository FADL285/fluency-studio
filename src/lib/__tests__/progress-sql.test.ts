// @vitest-environment node
import { writeFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema";
import { buildStudyHistory } from "./fixtures/study-history";

/**
 * Runs the progress and reminder queries against a real Postgres (PGlite in-process),
 * with a realistic 8-week study history, so the SQL (time zones, grouping, claims) is exercised.
 */
const holder = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  return { ...actual, isDatabaseConfigured: () => true, getDb: () => holder.db };
});

const USER = "user-fadl";
// 20:30 in Cairo (UTC+2 in December).
const NOW = new Date("2026-12-19T18:30:00Z");

let pg: PGlite;
let db: ReturnType<typeof drizzle<typeof schema>>;

beforeAll(async () => {
  pg = new PGlite({ extensions: { vector } });
  await pg.exec("create extension if not exists vector;");
  db = drizzle({ client: pg, schema });
  holder.db = db;

  const { generateDrizzleJson, generateMigration } = await import("drizzle-kit/api");
  const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema));
  for (const statement of statements) await pg.exec(statement);

  const created = new Date(NOW.getTime() - 90 * 86_400_000);
  await db.insert(schema.users).values({
    id: USER,
    name: "Fadl",
    email: "learner@example.test",
    emailVerified: true,
    createdAt: created,
    updatedAt: created,
  });
  await db.insert(schema.userProfile).values({ id: "profile-1", userId: USER, dailyGoalMinutes: 15 });

  const history = buildStudyHistory(USER, NOW);
  await db.insert(schema.fsrsCards).values(history.cards);
  for (let i = 0; i < history.logs.length; i += 500) {
    await db.insert(schema.reviewLogs).values(history.logs.slice(i, i + 500));
  }

  await db.insert(schema.courses).values({ id: "course-1", userId: USER, title: "Level 3 (Speak Up)" });
  await db.insert(schema.courseLessons).values([
    { id: "lesson-1", courseId: "course-1", userId: USER, title: "Session 1: Small talk", position: 0 },
    { id: "lesson-2", courseId: "course-1", userId: USER, title: "Session 2: At work", position: 1 },
  ]);
  await db.insert(schema.lessonItems).values(
    history.cards.slice(60, 100).map((card, i) => ({
      id: `li-${i}`,
      lessonId: i < 20 ? "lesson-1" : "lesson-2",
      userId: USER,
      itemType: card.itemType,
      itemId: card.itemId,
    })),
  );
}, 60_000);

afterAll(async () => {
  await pg?.close();
});

describe("progress on Postgres", () => {
  it("summarizes a realistic history in Cairo days", async () => {
    const { getProgressForUser } = await import("@/lib/progress/store");
    const progress = await getProgressForUser(
      { id: USER, name: "Fadl", email: "learner@example.test", isDemoMode: false },
      NOW,
    );

    if (process.env.DUMP_PROGRESS_JSON) {
      writeFileSync(process.env.DUMP_PROGRESS_JSON, JSON.stringify(progress, null, 2));
    }

    expect(progress.todayKey).toBe("2026-12-19");
    expect(progress.today.goalMinutes).toBe(15);
    expect(progress.today.reviews).toBe(34);
    expect(progress.today.minutes).toBeGreaterThan(5);
    expect(progress.today.minutes).toBeLessThan(15);
    // Offsets 0..8 studied, offset 9 missed.
    expect(progress.streak).toBe(9);
    expect(progress.history).toHaveLength(84);
    expect(progress.history.at(-1)?.day).toBe("2026-12-19");
    expect(progress.history.find((d) => d.day === "2026-12-10")?.reviews).toBe(0);
    expect(progress.week.activeDays).toBe(7);

    expect(progress.forecast).toHaveLength(7);
    expect(progress.forecast[0].day).toBe("2026-12-19");
    // Overdue and new cards are all counted today.
    expect(progress.forecast[0].due).toBeGreaterThanOrEqual(40);
    expect(progress.forecast.slice(1).some((d) => d.due > 0)).toBe(true);

    expect(progress.cards).toEqual({ total: 140, new: 18, learning: 14, young: 58, mature: 50 });
    expect(progress.retention.rate).toBeGreaterThan(0.85);
    expect(progress.retention.rate).toBeLessThan(0.95);

    expect(progress.courses).toEqual([
      expect.objectContaining({ id: "course-1", total: 40 }),
    ]);
    expect(progress.courses[0].learned).toBeGreaterThan(10);
  });
});

describe("daily reminder on Postgres", () => {
  it("claims each reminder once per Cairo day and only after its hour", async () => {
    const store = await import("@/lib/reminders/store");
    await store.saveReminderSettings(USER, { enabled: true, hour: 21 });

    // 20:30 Cairo: before the chosen hour.
    expect(await store.claimDueReminders(NOW, 20)).toEqual([]);
    const at21 = new Date("2026-12-19T19:05:00Z");
    expect(await store.claimDueReminders(at21, 21)).toEqual([USER]);
    // A second run in the same hour (or a retry) sends nothing.
    expect(await store.claimDueReminders(at21, 21)).toEqual([]);
    expect(await store.claimDueReminders(new Date("2026-12-19T21:05:00Z"), 23)).toEqual([]);
    // Next Cairo day.
    expect(await store.claimDueReminders(new Date("2026-12-20T19:05:00Z"), 21)).toEqual([USER]);
  });

  it("reads the facts for the reminder text", async () => {
    const { getReminderFacts } = await import("@/lib/reminders/store");
    const facts = await getReminderFacts(USER, NOW);
    expect(facts.reviewedToday).toBe(34);
    expect(facts.streak).toBe(9);
    expect(facts.dueCards).toBeGreaterThanOrEqual(40);
  });

  it("keeps one row per push endpoint and moves it to whoever saved it last", async () => {
    const store = await import("@/lib/reminders/store");
    const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: "k", auth: "a" };
    await store.saveSubscription(USER, sub, "Android");
    await store.saveSubscription(USER, { ...sub, p256dh: "k2" }, "Android");
    expect(await store.listSubscriptions(USER)).toEqual([{ ...sub, p256dh: "k2" }]);
    expect((await store.getReminderSettings(USER)).devices).toBe(1);
    await store.removeSubscription(USER, sub.endpoint);
    expect(await store.listSubscriptions(USER)).toEqual([]);
  });

  it("skips suspended accounts", async () => {
    const store = await import("@/lib/reminders/store");
    await db.update(schema.users).set({ accessStatus: "revoked" });
    expect(await store.claimDueReminders(new Date("2026-12-21T19:05:00Z"), 21)).toEqual([]);
    await db.update(schema.users).set({ accessStatus: "active" });
  });
});

describe("changing the reminder hour", () => {
  it("never sends a second reminder on the same day", async () => {
    const store = await import("@/lib/reminders/store");
    await store.saveReminderSettings(USER, { enabled: true, hour: 8 });
    const morning = new Date("2026-12-22T07:05:00Z"); // 09:05 Cairo
    expect(await store.claimDueReminders(morning, 9)).toEqual([USER]);
    await store.saveReminderSettings(USER, { hour: 10 });
    expect(await store.claimDueReminders(new Date("2026-12-22T08:05:00Z"), 10)).toEqual([]);
  });
});
