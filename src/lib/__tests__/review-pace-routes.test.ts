import { beforeEach, expect, it, vi } from "vitest";
import { createInitialFsrsCard } from "@/lib/fsrs/scheduler";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { DEMO_USER_ID } from "@/lib/demo/seed-data";
import type { FsrsCardDto } from "@/lib/types/domain";

vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return { ...actual, resolveRequestUser: async () => actual.DEMO_USER };
});

const { GET: getCards } = await import("@/app/api/fsrs/cards/route");
const { POST: review } = await import("@/app/api/fsrs/review/route");
const { GET: getSettings, PATCH: patchSettings } = await import(
  "@/app/api/fsrs/settings/route"
);

const past = new Date(Date.now() - 60_000);

async function seed(newCount: number, reviewCount: number) {
  const db = getDb();
  await db.delete(schema.reviewLogs).where(eq(schema.reviewLogs.userId, DEMO_USER_ID));
  await db.delete(schema.fsrsCards).where(eq(schema.fsrsCards.userId, DEMO_USER_ID));
  await db.delete(schema.reviewSettings).where(eq(schema.reviewSettings.userId, DEMO_USER_ID));
  await db.delete(schema.vocabItems).where(eq(schema.vocabItems.userId, DEMO_USER_ID));

  const ids = [
    ...Array.from({ length: newCount }, (_, i) => `new-${i}`),
    ...Array.from({ length: reviewCount }, (_, i) => `rev-${i}`),
  ];
  await db.insert(schema.vocabItems).values(
    ids.map((id) => ({
      id: `vocab-${id}`,
      userId: DEMO_USER_ID,
      term: id,
      normalizedLemma: id,
      primaryMeaningAr: "كلمة",
    })),
  );
  const cards: FsrsCardDto[] = [];
  for (const id of ids) {
    const card = await createInitialFsrsCard({
      id,
      userId: DEMO_USER_ID,
      itemType: "vocab",
      itemId: `vocab-${id}`,
      now: past,
    });
    cards.push(
      id.startsWith("rev-")
        ? {
            ...card,
            state: 2,
            reps: 3,
            stability: 5,
            difficulty: 5,
            lastReview: new Date(Date.now() - 5 * 86_400_000).toISOString(),
            due: past.toISOString(),
          }
        : card,
    );
  }
  await db.insert(schema.fsrsCards).values(
    cards.map((card) => ({
      ...card,
      due: new Date(card.due),
      lastReview: card.lastReview ? new Date(card.lastReview) : null,
    })),
  );
}

const json = (response: Response) => response.json() as Promise<Record<string, unknown>>;

beforeEach(async () => {
  vi.stubEnv("DATABASE_URL", "");
  await seed(40, 5);
});

it("introduces only the daily limit of new cards and keeps every review", async () => {
  const body = await json(await getCards(new Request("https://x.test/api/fsrs/cards")));
  const due = body.dueCards as { card: FsrsCardDto }[];
  expect(due).toHaveLength(5 + 15);
  expect(due.slice(0, 5).every((view) => view.card.state === 2)).toBe(true);
  expect(body.totalDue).toBe(20);
  expect(body.newHeldBack).toBe(25);
  expect(body.sessionSize).toBe(20);
  // The browser saves cards offline only under the account that owns them.
  expect(body.userId).toBe(DEMO_USER_ID);
});

it("counts new cards already started today", async () => {
  for (const id of ["new-0", "new-1", "new-2"]) {
    const response = await review(
      new Request("https://x.test/api/fsrs/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId: id, rating: "good" }),
      }),
    );
    expect(response.status).toBe(200);
  }
  const body = await json(await getCards(new Request("https://x.test/api/fsrs/cards")));
  const due = body.dueCards as { card: FsrsCardDto }[];
  // The three learning cards may or may not be due again; new ones are capped at 15 - 3.
  expect(due.filter((view) => view.card.state === 0)).toHaveLength(12);
});

it("practice-all ignores the limit", async () => {
  const body = await json(
    await getCards(new Request("https://x.test/api/fsrs/cards?includeAll=true")),
  );
  expect((body.dueCards as unknown[]).length).toBe(45);
  expect(body.totalDue).toBe(45);
  expect(body.newHeldBack).toBe(0);
});

it("saves and validates review settings", async () => {
  const patch = (payload: unknown) =>
    patchSettings(
      new Request("https://x.test/api/fsrs/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    );
  expect((await patch({ newCardsPerDay: 0 })).status).toBe(400);
  expect((await patch({ sessionSize: 10, extra: 1 })).status).toBe(400);
  const saved = await json(await patch({ newCardsPerDay: 5, sessionSize: 10 }));
  expect(saved.settings).toEqual({ newCardsPerDay: 5, sessionSize: 10 });
  const loaded = await json(await getSettings(new Request("https://x.test/api/fsrs/settings")));
  expect(loaded.settings).toEqual({ newCardsPerDay: 5, sessionSize: 10 });

  const body = await json(await getCards(new Request("https://x.test/api/fsrs/cards")));
  expect((body.dueCards as unknown[]).length).toBe(5 + 5);
  expect(body.sessionSize).toBe(10);
});
