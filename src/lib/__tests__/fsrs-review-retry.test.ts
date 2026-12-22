import { and, eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import { getDb, schema } from "@/lib/db";
import { DEMO_USER_ID } from "@/lib/demo/seed-data";
import { createInitialFsrsCard } from "@/lib/fsrs/scheduler";

vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return { ...actual, resolveRequestUser: async () => actual.DEMO_USER };
});

const { POST: review } = await import("@/app/api/fsrs/review/route");
const { POST: sync } = await import("@/app/api/fsrs/sync/route");

const CARD_ID = "retry-card";

async function seedCard() {
  const db = getDb();
  await db
    .delete(schema.reviewLogs)
    .where(and(eq(schema.reviewLogs.userId, DEMO_USER_ID), eq(schema.reviewLogs.cardId, CARD_ID)));
  await db.delete(schema.fsrsCards).where(eq(schema.fsrsCards.id, CARD_ID));
  await db.delete(schema.vocabItems).where(eq(schema.vocabItems.id, "vocab-retry"));
  await db.insert(schema.vocabItems).values({
    id: "vocab-retry",
    userId: DEMO_USER_ID,
    term: "follow up",
    normalizedLemma: "follow up",
    primaryMeaningAr: "يتابع",
  });
  const card = await createInitialFsrsCard({
    id: CARD_ID,
    userId: DEMO_USER_ID,
    itemType: "vocab",
    itemId: "vocab-retry",
    now: new Date(Date.now() - 60_000),
  });
  await db.insert(schema.fsrsCards).values({
    ...card,
    due: new Date(card.due),
    lastReview: card.lastReview ? new Date(card.lastReview) : null,
  });
}

const post = (body: unknown) =>
  review(
    new Request("https://x.test/api/fsrs/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

async function logsForCard() {
  return getDb()
    .select({ reviewedAt: schema.reviewLogs.reviewedAt })
    .from(schema.reviewLogs)
    .where(and(eq(schema.reviewLogs.userId, DEMO_USER_ID), eq(schema.reviewLogs.cardId, CARD_ID)));
}

beforeEach(async () => {
  vi.stubEnv("DATABASE_URL", "");
  await seedCard();
});

it("records an online review at the device's rating time", async () => {
  const reviewedAt = new Date(Date.now() - 5_000).toISOString();
  const response = await post({ cardId: CARD_ID, rating: "good", durationMs: 4000, reviewedAt });
  expect(response.status).toBe(200);
  const logs = await logsForCard();
  expect(logs.map((log) => log.reviewedAt.toISOString())).toEqual([reviewedAt]);
});

it("answers a retried online review without rating the card twice", async () => {
  const reviewedAt = new Date(Date.now() - 5_000).toISOString();
  const first = await post({ cardId: CARD_ID, rating: "good", durationMs: 4000, reviewedAt });
  const firstCard = ((await first.json()) as { card: { reps: number } }).card;
  const retry = await post({ cardId: CARD_ID, rating: "good", durationMs: 4000, reviewedAt });
  const body = (await retry.json()) as { duplicate?: boolean; card: { reps: number } };

  expect(retry.status).toBe(200);
  expect(body.duplicate).toBe(true);
  expect(body.card.reps).toBe(firstCard.reps);
  expect(await logsForCard()).toHaveLength(1);
});

it("skips on sync a queued review whose online request was saved but not confirmed", async () => {
  const reviewedAt = new Date(Date.now() - 5_000).toISOString();
  await post({ cardId: CARD_ID, rating: "good", durationMs: 4000, reviewedAt });

  // The response was lost, so the player queued the same rating with the same time.
  const response = await sync(
    new Request("https://x.test/api/fsrs/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reviews: [{ id: "q1", cardId: CARD_ID, rating: "good", reviewedAt, durationMs: 4000 }],
      }),
    }),
  );
  const body = (await response.json()) as { syncedCount: number; duplicateIds: string[] };

  expect(body.syncedCount).toBe(0);
  expect(body.duplicateIds).toEqual(["q1"]);
  expect(await logsForCard()).toHaveLength(1);
});

it("rates a card once when a retry races the original request", async () => {
  const reviewedAt = new Date(Date.now() - 5_000).toISOString();
  const body = { cardId: CARD_ID, rating: "good", durationMs: 4000, reviewedAt };
  const responses = await Promise.all([post(body), post(body)]);
  const results = await Promise.all(
    responses.map((r) => r.json() as Promise<{ duplicate?: boolean; card: { reps: number } }>),
  );

  expect(responses.map((r) => r.status)).toEqual([200, 200]);
  expect(results.filter((r) => r.duplicate)).toHaveLength(1);
  expect(results.map((r) => r.card.reps)).toEqual([1, 1]);
  expect(await logsForCard()).toHaveLength(1);
});

it("recognises a retry from a device whose clock runs ahead, and schedules from server time", async () => {
  const ahead = new Date(Date.now() + 60 * 60_000).toISOString();
  const before = Date.now();
  await post({ cardId: CARD_ID, rating: "good", durationMs: 4000, reviewedAt: ahead });
  const retry = await post({ cardId: CARD_ID, rating: "good", durationMs: 4000, reviewedAt: ahead });

  expect(((await retry.json()) as { duplicate?: boolean }).duplicate).toBe(true);
  const logs = await logsForCard();
  expect(logs.map((log) => log.reviewedAt.toISOString())).toEqual([ahead]);
  const [card] = await getDb()
    .select({ lastReview: schema.fsrsCards.lastReview })
    .from(schema.fsrsCards)
    .where(eq(schema.fsrsCards.id, CARD_ID));
  expect(card.lastReview!.getTime()).toBeGreaterThanOrEqual(before - 1000);
  expect(card.lastReview!.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
});
