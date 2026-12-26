import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FsrsDueCardView } from "@/lib/types/domain";

/** The saved copies on this device: object stores as maps. */
const stores = vi.hoisted(() => ({
  dueCards: new Map<string, unknown>(),
  pendingReviews: new Map<string, unknown>(),
}));
vi.mock("idb", () => {
  type Store = keyof typeof stores;
  const store = (name: Store) => ({
    getAll: async () => [...stores[name].values()],
    put: async (record: { id: string }) => void stores[name].set(record.id, record),
    delete: async (id: string) => void stores[name].delete(id),
  });
  return {
    openDB: async () => ({
      getAll: (name: Store) => store(name).getAll(),
      put: (name: Store, record: { id: string }) => store(name).put(record),
      delete: (name: Store, id: string) => store(name).delete(id),
      transaction: (name: Store) => ({ store: store(name), done: Promise.resolve() }),
    }),
  };
});

import { createReviewSession, type ReviewSession } from "@/features/flashcards/review-session";

const USER = "learner";
const view = (id: string, term = id): FsrsDueCardView =>
  ({ card: { id, itemType: "vocab" }, vocab: { id: `word-${id}`, term } }) as unknown as FsrsDueCardView;

interface QueuedReview {
  id: string;
  cardId: string;
}
/** A server the tests can take down, sign another account into, or delete cards from. */
const server = {
  up: true,
  account: USER,
  sessionSize: 20,
  due: [] as FsrsDueCardView[],
  all: [] as FsrsDueCardView[],
  deleted: new Set<string>(),
  saved: [] as string[],
  requests: [] as string[],
};

async function answer(url: string, init?: RequestInit): Promise<Response> {
  server.requests.push(url);
  if (!navigator.onLine) throw new TypeError("Failed to fetch");
  if (!server.up) return new Response(null, { status: 503 });
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  if (url.startsWith("/api/fsrs/cards")) {
    const cards = url.includes("includeAll") ? server.all : server.due;
    return Response.json({
      userId: server.account,
      dueCards: cards.filter(({ card }) => !server.saved.includes(card.id)),
      totalCards: server.all.length,
      sessionSize: server.sessionSize,
    });
  }
  const isGone = (cardId: string) => server.deleted.has(cardId) || server.account !== USER;
  if (url === "/api/fsrs/review") {
    if (isGone(body.cardId)) return Response.json({ error: "FSRS card not found." }, { status: 404 });
    server.saved.push(body.cardId);
    return Response.json({});
  }
  const reviews = body.reviews as QueuedReview[];
  const applied = reviews.filter(({ cardId }) => !isGone(cardId));
  server.saved.push(...applied.map(({ cardId }) => cardId));
  return Response.json({
    userId: server.account,
    appliedIds: applied.map(({ id }) => id),
    duplicateIds: [],
    unresolvedIds: reviews.filter(({ cardId }) => isGone(cardId)).map(({ id }) => id),
    failedIds: [],
  });
}

const notices: string[] = [];
const stops: Array<() => void> = [];
const device = { onLine: true };

async function open(): Promise<ReviewSession> {
  const session = createReviewSession({
    userId: USER,
    onNotice: ({ text }) => notices.push(text),
    onStudyDataChanged: () => {},
  });
  stops.push(session.start());
  await vi.waitFor(() => expect(session.getState().loading).toBe(false));
  return session;
}
const queueOf = (session: ReviewSession) => session.getState().queue.map(({ card }) => card.id);
const waiting = () => [...stores.pendingReviews.values()].map((entry) => (entry as QueuedReview).cardId);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  Object.assign(server, {
    up: true, account: USER, sessionSize: 20, saved: [], requests: [], deleted: new Set(),
    due: [view("a"), view("b"), view("c")],
    all: [view("a"), view("b"), view("c"), view("d")],
  });
  stores.dueCards.clear();
  stores.pendingReviews.clear();
  notices.length = 0;
  device.onLine = true;
  vi.stubGlobal("window", { indexedDB: {} });
  vi.stubGlobal("navigator", device);
  vi.stubGlobal("fetch", vi.fn(answer));
});
afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("review session", () => {
  it("moves to the next card and counts the review", async () => {
    const session = await open();
    session.flip(true);
    await session.rate("good");
    expect(session.getState()).toMatchObject({ completedCount: 1, chunkDone: 1, chunkTotal: 3, flipped: false });
    expect(queueOf(session)).toEqual(["b", "c"]);
    expect(server.saved).toEqual(["a"]);
  });

  it("brings a forgotten card back until the learner remembers it", async () => {
    const session = await open();
    await session.rate("again");
    expect(queueOf(session)).toEqual(["b", "c", "a"]);
    expect(session.getState()).toMatchObject({ completedCount: 0, chunkDone: 0, chunkTotal: 3, isRetry: false });

    await session.rate("good");
    await session.rate("good");
    expect(session.getState()).toMatchObject({ completedCount: 2, isRetry: true, flipped: false });
    session.flip(true);
    await session.rate("again");
    // The only card left: it comes straight back, face down.
    expect(queueOf(session)).toEqual(["a"]);
    expect(session.getState().flipped).toBe(false);
    await session.rate("hard");
    expect(session.getState()).toMatchObject({ current: null, completedCount: 3, chunkDone: 3, isRetry: false });
  });

  it("shows a forgotten card again before the break", async () => {
    server.sessionSize = 2;
    const session = await open();
    await session.rate("again");
    expect(queueOf(session)).toEqual(["b", "a", "c"]);
    await session.rate("good");
    expect(session.getState().onBreak).toBe(false);
    await session.rate("good");
    expect(session.getState().onBreak).toBe(true);
  });

  it("keeps a forgotten card when the cards are refreshed", async () => {
    const session = await open();
    await session.rate("again");
    await session.refresh();
    expect(queueOf(session)).toEqual(["b", "c", "a"]);
  });

  it("brings a card forgotten offline back too, and queues each rating", async () => {
    const session = await open();
    device.onLine = false;
    session.setOnline(false);
    await session.rate("again");
    await session.rate("good");
    await session.rate("good");
    vi.advanceTimersByTime(5);
    await session.rate("good");
    expect(waiting()).toEqual(["a", "b", "c", "a"]);
    expect(session.getState().completedCount).toBe(3);
  });

  it("sends reviews left from an earlier visit before it loads the cards", async () => {
    stores.pendingReviews.set("old", { id: "old", userId: USER, cardId: "a", rating: "good", reviewedAt: "2026-12-01T00:00:00.000Z" });

    const session = await open();
    expect(waiting()).toEqual([]);
    expect(notices).toContain("Synced 1 offline review.");
    expect(queueOf(session)).toEqual(["b", "c"]);
  });

  it("retries by itself after the server fails, without losing the learner's place", async () => {
    const session = await open();
    server.up = false;
    await session.rate("good");
    expect(waiting()).toEqual(["a"]);

    server.up = true;
    session.flip(true);
    await vi.advanceTimersByTimeAsync(31_000);
    await vi.waitFor(() => expect(session.getState().pendingCount).toBe(0));
    expect(server.saved).toEqual(["a"]);
    expect(session.getState()).toMatchObject({ completedCount: 1, chunkDone: 1, chunkTotal: 3, flipped: true });
    expect(session.getState().current?.card.id).toBe("b");
  });

  it("does not show a card again while its rating is still waiting", async () => {
    const session = await open();
    vi.mocked(fetch).mockImplementation(async (url, init) =>
      String(url).startsWith("/api/fsrs/cards") ? answer(String(url), init) : new Response(null, { status: 500 }),
    );
    await session.rate("good");
    await session.load();
    expect(queueOf(session)).toEqual(["b", "c"]);
  });

  it("syncs when the connection returns", async () => {
    const session = await open();
    device.onLine = false;
    session.setOnline(false);
    await session.rate("hard");
    expect(session.getState()).toMatchObject({ pendingCount: 1, completedCount: 1 });
    device.onLine = true;
    session.setOnline(true);
    await vi.waitFor(() => expect(waiting()).toEqual([]));
    expect(server.saved).toEqual(["a"]);
  });

  it("forgets a queued review once its card was deleted", async () => {
    const session = await open();
    server.up = false;
    await session.rate("good");
    server.up = true;
    server.deleted.add("a");
    await session.syncNow();
    expect(waiting()).toEqual([]);
    expect(notices).toContain("Removed 1 offline review of cards that no longer exist.");
  });

  it("keeps queued reviews when another account signed in from a second tab", async () => {
    const session = await open();
    server.up = false;
    await session.rate("good");
    Object.assign(server, { up: true, account: "someone-else" });
    await session.syncNow();
    expect(waiting()).toEqual(["a"]);
  });

  it("does not show cards of another account that signed in from a second tab", async () => {
    const session = await open();
    Object.assign(server, { account: "someone-else", due: [view("theirs")], all: [view("theirs")] });
    await session.refresh();
    expect(queueOf(session)).toEqual(["a", "b", "c"]);
    for (const practiceAll of [false, true]) {
      await session.load(practiceAll);
      expect(queueOf(session)).toEqual([]);
      expect(session.getState().loadError).toContain("Another account");
    }
  });

  it("skips a card that was deleted while it was on screen", async () => {
    const session = await open();
    server.deleted.add("a");
    await session.rate("good");
    expect(session.getState()).toMatchObject({ completedCount: 0, chunkTotal: 2 });
    expect(queueOf(session)).toEqual(["b", "c"]);
  });

  it("adds a word saved mid-review at the end, and keeps the card, progress and practice mode", async () => {
    const session = await open();
    await session.load(true);
    await session.rate("good");
    session.flip(true);
    server.all = [view("new"), ...server.all.filter(({ card }) => card.id !== "c"), view("a")];
    await session.refresh();
    expect(queueOf(session)).toEqual(["b", "d", "new"]);
    expect(session.getState()).toMatchObject({ practiceAll: true, completedCount: 1, chunkDone: 1, flipped: true });
  });

  it("pauses after each chunk and stays on the break when cards change", async () => {
    server.sessionSize = 2;
    const session = await open();
    await session.rate("good");
    await session.rate("good");
    expect(session.getState()).toMatchObject({ onBreak: true, current: null });
    await session.refresh();
    expect(session.getState().onBreak).toBe(true);
    session.startNextChunk();
    expect(session.getState()).toMatchObject({ onBreak: false, chunkDone: 0, chunkTotal: 1 });
  });

  it("works from the saved copy offline", async () => {
    await open();
    device.onLine = false;
    const session = await open();
    expect(session.getState().offlineCopy).toBe(true);
    expect(queueOf(session)).toEqual(["a", "b", "c"]);
    await session.rate("good");
    expect(queueOf(await open())).toEqual(["b", "c"]);
  });
});
