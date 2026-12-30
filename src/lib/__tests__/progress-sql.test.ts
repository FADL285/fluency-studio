// @vitest-environment node
import { writeFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema";
import { buildStudyHistory } from "./fixtures/study-history";

/**
 * Runs the progress and reminder queries against a real Postgres (PGlite in-process),
 * with a realistic 8-week study history, so the SQL (time zones, grouping, claims) is exercised.
 */
const holder = vi.hoisted(() => ({ db: null as unknown, failEndpoints: new Set<string>(), sent: [] as string[] }));

vi.mock("web-push", () => {
  class WebPushError extends Error {
    constructor(
      message: string,
      public statusCode: number,
    ) {
      super(message);
    }
  }
  return {
    WebPushError,
    sendNotification: vi.fn(async (sub: { endpoint: string }) => {
      if (holder.failEndpoints.has(sub.endpoint)) throw new WebPushError("push service down", 503);
      holder.sent.push(sub.endpoint);
      return { statusCode: 201 };
    }),
  };
});

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  return { ...actual, isDemoMode: () => false, getDb: () => holder.db };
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
      { id: USER },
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

  it("counts speaking and journal days in the minutes and the streak", async () => {
    const { getProgressForUser } = await import("@/lib/progress/store");
    const { countTalksSince } = await import("@/lib/daily-plan/activity");
    const user = { id: USER };
    const dayOf = async (day: string) => {
      const progress = await getProgressForUser(user, NOW);
      return { streak: progress.streak, ...progress.history.find((d) => d.day === day) };
    };
    // The day with no reviews, which ends the streak.
    expect(await dayOf("2026-12-10")).toMatchObject({ streak: 9, minutes: 0 });
    const missedDay = new Date("2026-12-10T17:00:00Z");
    expect(await countTalksSince(db as never, USER, NOW)).toEqual({ talks: 0, conversations: 0 });

    const session = { userId: USER, topic: "Small talk", transcript: "User: hi", createdAt: missedDay };
    await db.insert(schema.speakingSessions).values([
      { ...session, id: "talk-1", durationSec: 300 },
      // A page left open for ten hours.
      { ...session, id: "talk-2", durationSec: 36_000 },
    ]);
    await db
      .insert(schema.journalEntries)
      .values({ id: "journal-1", userId: USER, entryText: "Today I learned", createdAt: missedDay });

    const after = await dayOf("2026-12-10");
    expect(after).toMatchObject({ reviews: 0, minutes: 5 + 30 + 1 });
    expect(after.streak).toBeGreaterThan(9);
    expect(await countTalksSince(db as never, USER, missedDay)).toEqual({ talks: 3, conversations: 2 });

    await db.delete(schema.speakingSessions);
    await db.delete(schema.journalEntries);
  });
});

describe("daily reminder on Postgres", () => {
  it("claims each reminder once per Cairo day and only after its hour", async () => {
    const store = await import("@/lib/reminders/store");
    await store.saveReminderSettings(USER, { enabled: true, hour: 21 });

    // 20:30 Cairo: before the chosen hour.
    expect(await store.claimDueReminders(NOW, 50)).toEqual([]);
    const at21 = new Date("2026-12-19T19:05:00Z");
    expect(await store.claimDueReminders(at21, 50)).toEqual([USER]);
    await store.finishClaim(USER, at21);
    // A second run in the same hour (or a retry) sends nothing.
    expect(await store.claimDueReminders(at21, 50)).toEqual([]);
    expect(await store.claimDueReminders(new Date("2026-12-19T21:05:00Z"), 50)).toEqual([]);
    // Next Cairo day.
    const nextDay = new Date("2026-12-20T19:05:00Z");
    expect(await store.claimDueReminders(nextDay, 50)).toEqual([USER]);
    await store.finishClaim(USER, nextDay);
  });

  it("lets the next run retry a claim whose run died before finishing", async () => {
    const store = await import("@/lib/reminders/store");
    const claimedAt = new Date("2026-12-21T19:05:00Z");
    expect(await store.claimDueReminders(claimedAt, 50)).toEqual([USER]);
    // The run is cut off here (route timeout): no finishClaim, no releaseClaim.
    const soon = new Date(claimedAt.getTime() + 5 * 60_000);
    expect(await store.claimDueReminders(soon, 50)).toEqual([]);
    const nextRun = new Date(claimedAt.getTime() + 60 * 60_000);
    expect(await store.claimDueReminders(nextRun, 50)).toEqual([USER]);
    await store.finishClaim(USER, nextRun);
    expect(await store.claimDueReminders(new Date(nextRun.getTime() + 60 * 60_000), 50)).toEqual([]);
  });

  it("retries an interrupted 11 PM reminder at the half-hour run, before midnight", async () => {
    const store = await import("@/lib/reminders/store");
    await store.saveReminderSettings(USER, { enabled: true, hour: 23 });
    const at2307 = new Date("2026-12-27T21:07:00Z"); // 23:07 Cairo
    expect(await store.claimDueReminders(at2307, 50)).toEqual([USER]);
    // Cut off before finishing; the :37 run of the same hour picks it up.
    const at2337 = new Date("2026-12-27T21:37:00Z");
    expect(await store.claimDueReminders(at2337, 50)).toEqual([USER]);
    await store.finishClaim(USER, at2337);
    await store.saveReminderSettings(USER, { hour: 21 });
  });

  it("follows the learner's own time zone for the hour and the day", async () => {
    const store = await import("@/lib/reminders/store");
    const { acceptedTimeZone } = await import("@/lib/reminders/time-zone");
    const timeZone = await acceptedTimeZone("America/New_York");
    expect(timeZone).toBe("America/New_York");
    await store.saveReminderSettings(USER, { enabled: true, hour: 8, timeZone: timeZone! });
    expect(await store.getReminderSettings(USER)).toMatchObject({
      hour: 8,
      timeZone: "America/New_York",
    });

    // 07:05 in New York (14:05 in Cairo): not yet.
    expect(await store.claimDueReminders(new Date("2026-12-28T12:05:00Z"), 50)).toEqual([]);
    const at8 = new Date("2026-12-28T13:05:00Z"); // 08:05 in New York
    expect(await store.claimDueReminders(at8, 50)).toEqual([USER]);
    await store.finishClaim(USER, at8);
    const [row] = await (holder.db as ReturnType<typeof drizzle>)
      .select({ lastSentDay: schema.studyReminders.lastSentDay })
      .from(schema.studyReminders)
      .where(eq(schema.studyReminders.userId, USER));
    expect(row.lastSentDay).toBe("2026-12-28");
    // 23:30 on the 28th in New York is already the 29th in Cairo: still the same day here.
    expect(await store.claimDueReminders(new Date("2026-12-29T04:30:00Z"), 50)).toEqual([]);
    // The next New York morning.
    const nextMorning = new Date("2026-12-29T13:05:00Z");
    expect(await store.claimDueReminders(nextMorning, 50)).toEqual([USER]);
    await store.finishClaim(USER, nextMorning);

    await (holder.db as ReturnType<typeof drizzle>)
      .update(schema.studyReminders)
      .set({ timeZone: null, reminderHour: 21 })
      .where(eq(schema.studyReminders.userId, USER));
  });

  it("accepts only time zones that both the browser and Postgres know", async () => {
    const { acceptedTimeZone } = await import("@/lib/reminders/time-zone");
    expect(await acceptedTimeZone("europe/berlin")).toBe("Europe/Berlin");
    expect(await acceptedTimeZone("Mars/Olympus_Mons")).toBeNull();
    expect(await acceptedTimeZone(undefined)).toBeNull();
  });

  it("reads the facts for the reminder text", async () => {
    const { getReminderFacts } = await import("@/lib/reminders/store");
    const facts = await getReminderFacts(USER, NOW);
    expect(facts.reviewedToday).toBe(34);
    expect(facts.streak).toBe(9);
    // 40+ cards are due on the calendar, but the default limit of 15 new cards a day holds
    // some new ones back, as the review queue does.
    expect(facts.dueCards).toBeGreaterThan(20);
    expect(facts.dueCards).toBeLessThan(40);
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
    expect(await store.claimDueReminders(new Date("2026-12-26T19:05:00Z"), 50)).toEqual([]);
    await db.update(schema.users).set({ accessStatus: "active" });
  });
});

describe("changing the reminder hour", () => {
  it("never sends a second reminder on the same day", async () => {
    const store = await import("@/lib/reminders/store");
    await store.saveReminderSettings(USER, { enabled: true, hour: 8 });
    const morning = new Date("2026-12-22T07:05:00Z"); // 09:05 Cairo
    expect(await store.claimDueReminders(morning, 50)).toEqual([USER]);
    await store.finishClaim(USER, morning);
    await store.saveReminderSettings(USER, { hour: 10 });
    expect(await store.claimDueReminders(new Date("2026-12-22T08:05:00Z"), 50)).toEqual([]);
  });
});

describe("changing the reminder time zone", () => {
  const lastSentDay = async () => {
    const [row] = await (holder.db as ReturnType<typeof drizzle>)
      .select({ lastSentDay: schema.studyReminders.lastSentDay })
      .from(schema.studyReminders)
      .where(eq(schema.studyReminders.userId, USER));
    return row.lastSentDay;
  };

  it("keeps a live claim exclusive and finishes it for the day it was taken", async () => {
    const store = await import("@/lib/reminders/store");
    await store.saveReminderSettings(USER, { enabled: true, hour: 0, timeZone: "Africa/Cairo" });
    // 00:30 on the 29th in Cairo, still the 28th in New York.
    const claimedAt = new Date("2026-12-28T22:30:00Z");
    expect(await store.claimDueReminders(claimedAt, 50)).toEqual([USER]);
    // The learner saves a new zone a minute later, while the run is still sending.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(claimedAt.getTime() + 60_000));
    try {
      await store.saveReminderSettings(USER, { timeZone: "America/New_York" });
    } finally {
      vi.useRealTimers();
    }
    expect(await lastSentDay()).toBe("2026-12-29~pending");
    // Another run inside the lease can't take it.
    const soon = new Date(claimedAt.getTime() + 2 * 60_000);
    expect(await store.claimDueReminders(soon, 50)).toEqual([]);
    await store.finishClaim(USER, soon);
    expect(await lastSentDay()).toBe("2026-12-29");
  });

  it("drops a day finished in the old zone's calendar", async () => {
    const store = await import("@/lib/reminders/store");
    await store.saveReminderSettings(USER, { enabled: true, hour: 0, timeZone: "Africa/Cairo" });
    const sentAt = new Date("2026-12-30T22:30:00Z"); // 00:30 on the 31st in Cairo
    expect(await store.claimDueReminders(sentAt, 50)).toEqual([USER]);
    await store.finishClaim(USER, sentAt);
    expect(await lastSentDay()).toBe("2026-12-31");

    // Same zone saved again: nothing changes.
    await store.saveReminderSettings(USER, { timeZone: "Africa/Cairo" });
    expect(await lastSentDay()).toBe("2026-12-31");

    // In New York that reminder came on the 30th, so the 31st there still gets one.
    await store.saveReminderSettings(USER, { timeZone: "America/New_York" });
    expect(await lastSentDay()).toBeNull();
    const nyMidnight = new Date("2026-12-31T05:30:00Z"); // 00:30 on the 31st in New York
    expect(await store.claimDueReminders(nyMidnight, 50)).toEqual([USER]);
    await store.finishClaim(USER, nyMidnight);

    await store.saveReminderSettings(USER, { hour: 21, timeZone: "Africa/Cairo" });
    await (holder.db as ReturnType<typeof drizzle>)
      .update(schema.studyReminders)
      .set({ timeZone: null, lastSentDay: null })
      .where(eq(schema.studyReminders.userId, USER));
  });
});

describe("new-card limit in counts", () => {
  it("counts only the new cards today's limit still allows", async () => {
    const { getReminderFacts } = await import("@/lib/reminders/store");
    const { getProgressForUser } = await import("@/lib/progress/store");
    await db
      .insert(schema.reviewSettings)
      .values({ userId: USER, newCardsPerDay: 200, sessionSize: 20 })
      .onConflictDoUpdate({ target: schema.reviewSettings.userId, set: { newCardsPerDay: 200 } });
    const roomy = (await getReminderFacts(USER, NOW)).dueCards;
    await db.update(schema.reviewSettings).set({ newCardsPerDay: 1 });
    const tight = (await getReminderFacts(USER, NOW)).dueCards;
    expect(tight).toBeLessThan(roomy);
    expect(tight).toBeGreaterThan(0);
    const progress = await getProgressForUser(
      { id: USER },
      NOW,
      "Africa/Cairo",
    );
    // The button promises exactly what the review queue will show.
    expect(progress.readyNow).toBe(tight);
    expect(progress.forecast[0].due).toBeGreaterThan(tight);
    await db.delete(schema.reviewSettings);
  });
});

describe("devices", () => {
  it("keeps the reminder on for other devices and turns it off with the last one", async () => {
    const store = await import("@/lib/reminders/store");
    await store.saveReminderSettings(USER, { enabled: true });
    const phone = { endpoint: "https://fcm.googleapis.com/fcm/send/phone", p256dh: "k", auth: "a" };
    const laptop = { endpoint: "https://updates.push.services.mozilla.com/wpush/v2/laptop", p256dh: "k", auth: "a" };
    await store.saveSubscription(USER, phone, "Android");
    await store.saveSubscription(USER, laptop, "Firefox");
    expect((await store.getReminderSettings(USER)).endpoints.sort()).toEqual(
      [phone.endpoint, laptop.endpoint].sort(),
    );
    await store.removeSubscription(USER, laptop.endpoint);
    expect(await store.getReminderSettings(USER)).toMatchObject({ enabled: true, devices: 1 });
    await store.removeSubscription(USER, phone.endpoint);
    expect(await store.getReminderSettings(USER)).toMatchObject({ enabled: false, devices: 0 });
    expect(await store.endpointOwner(phone.endpoint)).toBeNull();
  });
});

describe("hourly sweep", () => {
  const others = ["user-2", "user-3", "user-4"];

  beforeAll(async () => {
    const created = new Date(NOW.getTime() - 30 * 86_400_000);
    await db.insert(schema.users).values(
      others.map((id) => ({
        id,
        name: id,
        email: `${id}@example.test`,
        emailVerified: true,
        createdAt: created,
        updatedAt: created,
      })),
    );
    // Each learner has two cards due.
    const due = new Date(NOW.getTime() - 3_600_000);
    await db.insert(schema.fsrsCards).values(
      others.flatMap((userId) =>
        [1, 2].map((n) => ({
          id: `${userId}-card-${n}`,
          userId,
          itemType: "vocab" as const,
          itemId: `${userId}-word-${n}`,
          due,
          stability: 5,
          difficulty: 5,
          elapsedDays: 3,
          scheduledDays: 3,
          reps: 3,
          lapses: 0,
          state: 2,
        })),
      ),
    );
    const store = await import("@/lib/reminders/store");
    for (const userId of others) {
      await store.saveReminderSettings(userId, { enabled: true, hour: 20 });
      await store.saveSubscription(
        userId,
        { endpoint: `https://fcm.googleapis.com/fcm/send/${userId}`, p256dh: "k", auth: "a" },
        "Android",
      );
    }
    process.env.VAPID_PUBLIC_KEY = "test-public";
    process.env.VAPID_PRIVATE_KEY = "test-private";
  });

  afterAll(() => {
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
  });

  it("claims in batches and claims nobody twice", async () => {
    const store = await import("@/lib/reminders/store");
    const at = new Date("2026-12-23T18:05:00Z"); // 20:05 Cairo
    const first = await store.claimDueReminders(at, 2);
    expect(first).toHaveLength(2);
    const rest = await store.claimDueReminders(at, 2, first);
    expect(rest).toHaveLength(1);
    expect(await store.claimDueReminders(at, 2, [...first, ...rest])).toEqual([]);
    // A released claim is eligible again the same day.
    await store.releaseClaim(rest[0], at);
    expect(await store.claimDueReminders(at, 2)).toEqual(rest);
  });

  it("sends in batches and gives failed users back to the next run", async () => {
    const { runReminderSweep } = await import("@/lib/reminders/send");
    const at = new Date("2026-12-24T18:05:00Z");
    holder.sent = [];
    holder.failEndpoints = new Set(["https://fcm.googleapis.com/fcm/send/user-3"]);
    const result = await runReminderSweep(at, { batchSize: 2 });
    expect(result).toMatchObject({ users: 3, notified: 2, retried: 1, failed: 1, more: false });
    expect(holder.sent.sort()).toEqual([
      "https://fcm.googleapis.com/fcm/send/user-2",
      "https://fcm.googleapis.com/fcm/send/user-4",
    ]);

    // The push service recovers: the next hourly run reaches only the learner it missed.
    holder.failEndpoints = new Set();
    holder.sent = [];
    const later = await runReminderSweep(new Date("2026-12-24T19:05:00Z"), { batchSize: 2 });
    expect(later).toMatchObject({ users: 1, notified: 1, retried: 0 });
    expect(holder.sent).toEqual(["https://fcm.googleapis.com/fcm/send/user-3"]);
  });

  it("never resends a reminder that a run delivered before it died", async () => {
    const { runReminderSweep } = await import("@/lib/reminders/send");
    // user-2 got today's reminder at 20:05, then the run died before marking the day done:
    // its claim is still pending and expires.
    await db
      .update(schema.studyReminders)
      .set({ lastSentDay: "2026-12-24~pending", updatedAt: new Date("2026-12-24T18:05:00Z") })
      .where(eq(schema.studyReminders.userId, "user-2"));
    holder.sent = [];
    const result = await runReminderSweep(new Date("2026-12-24T18:37:00Z"), { batchSize: 5 });
    expect(result).toMatchObject({ users: 1, notified: 0, skipped: 1 });
    expect(holder.sent).toEqual([]);
  });

  it("treats an empty test endpoint as no device, never as every device", async () => {
    const { sendToUser } = await import("@/lib/reminders/send");
    holder.sent = [];
    const result = await sendToUser(
      "user-2",
      { title: "t", body: "b", url: "/vault", tag: "daily-review" },
      { publicKey: "p", privateKey: "k", subject: "https://example.test" },
      "",
    );
    expect(result).toEqual({ sent: 0, removed: 0, failed: 0 });
    expect(holder.sent).toEqual([]);
  });

  it("stops claiming when the time budget runs out and leaves the rest for later", async () => {
    const { runReminderSweep } = await import("@/lib/reminders/send");
    const result = await runReminderSweep(new Date("2026-12-25T18:05:00Z"), {
      batchSize: 1,
      budgetMs: -1,
    });
    expect(result).toMatchObject({ users: 0, more: true });
    const store = await import("@/lib/reminders/store");
    expect(await store.claimDueReminders(new Date("2026-12-25T18:05:00Z"), 50)).toHaveLength(3);
  });
});
