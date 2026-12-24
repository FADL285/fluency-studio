import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, schema } from "@/lib/db";
import { DEMO_USER_ID } from "@/lib/demo/seed-data";
import { createInitialFsrsCard } from "@/lib/fsrs/scheduler";
import type { FsrsCardDto } from "@/lib/types/domain";

const scheduler = vi.hoisted(() => ({ failFor: "", beforeSchedule: async () => {} }));

vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return { ...actual, resolveRequestUser: async () => actual.DEMO_USER };
});

vi.mock("@/lib/fsrs/scheduler", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/fsrs/scheduler")>();
  return {
    ...actual,
    reviewFsrsCard: async (...args: Parameters<typeof actual.reviewFsrsCard>) => {
      if (args[0].id === scheduler.failFor) throw new Error("This card can't be scheduled");
      const outcome = await actual.reviewFsrsCard(...args);
      await scheduler.beforeSchedule();
      return outcome;
    },
  };
});

const { POST: review } = await import("@/app/api/fsrs/review/route");
const { POST: sync } = await import("@/app/api/fsrs/sync/route");

const CARD_A = "sync-card-a";
const CARD_B = "sync-card-b";

async function seedCard(id: string) {
  const db = getDb();
  await db.delete(schema.fsrsCards).where(eq(schema.fsrsCards.id, id));
  await db.delete(schema.vocabItems).where(eq(schema.vocabItems.id, `vocab-${id}`));
  await db.insert(schema.vocabItems).values({
    id: `vocab-${id}`,
    userId: DEMO_USER_ID,
    term: id,
    normalizedLemma: id,
    primaryMeaningAr: "كلمة",
  });
  const card = await createInitialFsrsCard({
    id,
    userId: DEMO_USER_ID,
    itemType: "vocab",
    itemId: `vocab-${id}`,
    now: new Date(Date.now() - 60 * 60_000),
  });
  await db.insert(schema.fsrsCards).values({ ...card, due: new Date(card.due), lastReview: null });
}

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const request = (path: string, body: unknown) =>
  new Request(`https://x.test/api/fsrs/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

async function syncReviews(reviews: unknown[]) {
  const response = await sync(request("sync", { reviews }));
  expect(response.status).toBe(200);
  return (await response.json()) as {
    appliedIds: string[];
    duplicateIds: string[];
    unresolvedIds: string[];
    failedIds: string[];
    updatedCards: FsrsCardDto[];
  };
}

async function cardRow(id: string) {
  const [row] = await getDb().select().from(schema.fsrsCards).where(eq(schema.fsrsCards.id, id));
  return row;
}

async function logTimes(id: string) {
  const logs = await getDb()
    .select({ reviewedAt: schema.reviewLogs.reviewedAt })
    .from(schema.reviewLogs)
    .where(and(eq(schema.reviewLogs.userId, DEMO_USER_ID), eq(schema.reviewLogs.cardId, id)));
  return logs.map((log) => log.reviewedAt.toISOString()).sort();
}

describe("offline review sync", () => {
  beforeEach(async () => {
    vi.stubEnv("DATABASE_URL", "");
    scheduler.failFor = "";
    scheduler.beforeSchedule = async () => {};
    await seedCard(CARD_A);
    await seedCard(CARD_B);
  });

  it("schedules from server time when the device clock runs ahead, and keeps the device's time in the log", async () => {
    const ahead = new Date(Date.now() + 5 * 24 * 60 * 60_000).toISOString();
    const body = await syncReviews([{ id: "a1", cardId: CARD_A, rating: "good", reviewedAt: ahead }]);

    expect(body.appliedIds).toEqual(["a1"]);
    expect((await cardRow(CARD_A)).lastReview!.getTime()).toBeLessThanOrEqual(Date.now());
    expect(await logTimes(CARD_A)).toEqual([ahead]);
  });

  it("saves one rating once when its online request and its queued copy arrive together", async () => {
    const reviewedAt = minutesAgo(5);
    const [, body] = await Promise.all([
      review(request("review", { cardId: CARD_A, rating: "good", reviewedAt })),
      syncReviews([{ id: "a1", cardId: CARD_A, rating: "good", reviewedAt }]),
    ]);

    expect([...body.appliedIds, ...body.duplicateIds]).toEqual(["a1"]);
    expect((await cardRow(CARD_A)).reps).toBe(1);
    expect(await logTimes(CARD_A)).toEqual([reviewedAt]);
  });

  it("applies a queued rating to the fresh card when a different rating gets in first", async () => {
    const queuedAt = minutesAgo(5);
    const onlineAt = minutesAgo(1);
    // Another device's rating lands after sync read the card and before it writes.
    scheduler.beforeSchedule = async () => {
      scheduler.beforeSchedule = async () => {};
      await review(request("review", { cardId: CARD_A, rating: "good", reviewedAt: onlineAt }));
    };

    const body = await syncReviews([{ id: "a1", cardId: CARD_A, rating: "hard", reviewedAt: queuedAt }]);

    expect(body.appliedIds).toEqual(["a1"]);
    expect((await cardRow(CARD_A)).reps).toBe(2);
    expect(await logTimes(CARD_A)).toEqual([queuedAt, onlineAt]);
  });

  it("applies a review queued days ago to a card another device has rated since", async () => {
    const queuedAt = minutesAgo(3 * 24 * 60);
    const onlineAt = minutesAgo(1);
    await review(request("review", { cardId: CARD_A, rating: "good", reviewedAt: onlineAt }));

    const body = await syncReviews([{ id: "a1", cardId: CARD_A, rating: "hard", reviewedAt: queuedAt }]);

    expect(body.appliedIds).toEqual(["a1"]);
    const row = await cardRow(CARD_A);
    expect(row.reps).toBe(2);
    // The card never goes back in time: it was last seen when the other device rated it.
    expect(row.lastReview!.toISOString()).toBe(onlineAt);
    expect(row.due.getTime()).toBeGreaterThan(Date.parse(onlineAt));
    expect(await logTimes(CARD_A)).toEqual([queuedAt, onlineAt]);
  });

  it("keeps a review that fails queued, with the later ones of its card, and saves the rest", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    scheduler.failFor = CARD_A;

    const body = await syncReviews([
      { id: "a1", cardId: CARD_A, rating: "good", reviewedAt: minutesAgo(9) },
      { id: "b1", cardId: CARD_B, rating: "good", reviewedAt: minutesAgo(8) },
      { id: "a2", cardId: CARD_A, rating: "good", reviewedAt: minutesAgo(7) },
    ]);

    expect(body.failedIds).toEqual(["a1", "a2"]);
    expect(body.appliedIds).toEqual(["b1"]);
    expect((await cardRow(CARD_B)).reps).toBe(1);
  });

  it("applies queued reviews of one card in the order they were rated", async () => {
    const body = await syncReviews([
      { id: "later", cardId: CARD_A, rating: "good", reviewedAt: minutesAgo(5) },
      { id: "earlier", cardId: CARD_A, rating: "again", reviewedAt: minutesAgo(20) },
    ]);

    expect(body.appliedIds).toEqual(["earlier", "later"]);
    expect(body.updatedCards.map((card) => card.reps)).toEqual([2]);
  });
});
