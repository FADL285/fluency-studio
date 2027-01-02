import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FsrsDueCardView, VocabItemDto } from "@/lib/types/domain";

/** The saved copies on this device: object stores as maps. */
const stores = vi.hoisted(() => ({
  dueCards: new Map<string, unknown>(),
  pendingReviews: new Map<string, unknown>(),
}));
const storage = vi.hoisted(() => ({ unreadable: false }));
vi.mock("idb", () => {
  type Store = keyof typeof stores;
  const store = (name: Store) => ({
    getAll: async () => {
      if (name === "pendingReviews" && storage.unreadable) throw new Error("read failed");
      return [...stores[name].values()];
    },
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
const view = (id: string, term = id, state = 2): FsrsDueCardView =>
  ({
    card: { id, itemType: "vocab", reps: 0, state },
    vocab: { id: `word-${id}`, term },
    previewIntervals: { again: "1m", hard: "6m", good: "10m", easy: "8d" },
  }) as unknown as FsrsDueCardView;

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
  storage.unreadable = false;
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

  describe("a new word", () => {
    const fresh = (id: string) => view(id, id, 0);

    it("is taught first, and asked after the cards that follow it", async () => {
      server.due = [fresh("n1"), fresh("n2"), view("a")];
      const session = await open();
      expect(session.getState()).toMatchObject({ isLesson: true, chunkTotal: 3 });
      // Nothing to answer yet.
      session.flip(true);
      await session.rate("good");
      expect(session.getState()).toMatchObject({ flipped: false, completedCount: 0 });
      expect(server.saved).toEqual([]);

      session.finishLesson();
      expect(queueOf(session)).toEqual(["n2", "a", "n1"]);
      session.finishLesson();
      expect(queueOf(session)).toEqual(["a", "n1", "n2"]);
      expect(session.getState()).toMatchObject({ isLesson: false, chunkDone: 0 });
      // The card on screen is a question, so there is no lesson to finish.
      session.finishLesson();
      expect(queueOf(session)).toEqual(["a", "n1", "n2"]);

      await session.rate("good");
      expect(session.getState()).toMatchObject({ isLesson: false, completedCount: 1 });
      await session.rate("good");
      await session.rate("good");
      expect(session.getState()).toMatchObject({ current: null, completedCount: 3, chunkDone: 3 });
    });

    it("isn't taught again after it was forgotten or the cards were refreshed", async () => {
      server.due = [fresh("n1")];
      const session = await open();
      session.finishLesson();
      await session.refresh();
      expect(session.getState()).toMatchObject({ isLesson: false, isRetry: false });
      server.up = false;
      await session.rate("again");
      expect(session.getState()).toMatchObject({ isLesson: false, isRetry: true });
    });

    it("is still asked when a refresh leaves it out, as over today's limit", async () => {
      server.due = [view("new", "new", 0), view("b")];
      const session = await open();
      session.finishLesson();
      server.due = [view("b")];
      await session.refresh();
      expect(queueOf(session)).toEqual(["b", "new"]);
    });

    it("is asked before the break", async () => {
      server.sessionSize = 2;
      server.due = [fresh("n1"), view("a"), view("b")];
      const session = await open();
      session.finishLesson();
      expect(queueOf(session)).toEqual(["a", "n1", "b"]);
    });

    it("adds the reading time to the first answer", async () => {
      server.due = [fresh("n1")];
      const session = await open();
      vi.advanceTimersByTime(8_000);
      session.finishLesson();
      vi.advanceTimersByTime(3_000);
      await session.rate("good");
      const review = vi.mocked(fetch).mock.calls.find(([url]) => url === "/api/fsrs/review");
      expect(JSON.parse(String(review?.[1]?.body)).durationMs).toBeGreaterThanOrEqual(11_000);
    });

    it("needs no lesson for a recall card, whose word was learned already", async () => {
      const recall = fresh("n1");
      recall.card.itemType = "vocab_reverse";
      server.due = [recall];
      expect((await open()).getState().isLesson).toBe(false);
    });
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

  it("counts an answer the server hasn't seen, so the card comes back with its next example", async () => {
    const session = await open();
    expect(session.getState().timesAnswered).toBe(0);
    server.up = false;
    await session.rate("again");
    await session.rate("good");
    await session.rate("good");
    expect(session.getState()).toMatchObject({ isRetry: true, timesAnswered: 1 });
  });

  it("keeps a card's ratings in order when the first one could not be sent", async () => {
    server.due = [view("a")];
    const session = await open();
    server.up = false;
    await session.rate("again");
    server.up = true;
    server.requests.length = 0;
    vi.advanceTimersByTime(5);
    await session.rate("good");
    // Sent alone, Good would reach the server before the Again it answers.
    expect(server.requests).not.toContain("/api/fsrs/review");
    expect(waiting()).toEqual(["a", "a"]);
    await session.syncNow();
    const sync = vi.mocked(fetch).mock.calls.findLast(([url]) => url === "/api/fsrs/sync");
    const sent = JSON.parse(String(sync?.[1]?.body)).reviews as { rating: string }[];
    expect(sent.map(({ rating }) => rating)).toEqual(["again", "good"]);
    expect(session.getState().pendingCount).toBe(0);
  });

  it("still keeps the order when the waiting ratings can't be read", async () => {
    server.due = [view("a")];
    const session = await open();
    server.up = false;
    await session.rate("again");
    server.up = true;
    storage.unreadable = true;
    server.requests.length = 0;
    vi.advanceTimersByTime(5);
    await session.rate("good");
    expect(server.requests).not.toContain("/api/fsrs/review");
    expect(waiting()).toEqual(["a", "a"]);
  });

  it("drops a forgotten card that was deleted elsewhere", async () => {
    const session = await open();
    server.up = false;
    await session.rate("again");
    server.up = true;
    server.deleted.add("a");
    await session.syncNow();
    expect(queueOf(session)).toEqual(["b", "c"]);
    expect(session.getState()).toMatchObject({ chunkDone: 0, chunkTotal: 2 });
  });

  it("shows a returning card its new times, and none while the server hasn't given them", async () => {
    server.due = [view("a")];
    const session = await open();
    const times = { again: "1m", hard: "6m", good: "10m", easy: "7d" };
    vi.mocked(fetch).mockImplementationOnce(async () =>
      Response.json({ card: { ...view("a").card, reps: 1 }, previewIntervals: times }),
    );
    await session.rate("again");
    expect(session.getState().current?.previewIntervals).toEqual(times);
    // A card list from before the rating must not bring the old schedule back.
    await session.refresh();
    expect(session.getState().current).toMatchObject({ card: { reps: 1 }, previewIntervals: times });

    server.up = false;
    await session.rate("again");
    expect(session.getState().current?.previewIntervals.good).toBe("");
  });

  it("keeps the old times away while a rating is unsent, even when the list has the card", async () => {
    const session = await open();
    // Practising every card lists this one too, with its times from before the unsent rating.
    await session.load(true);
    server.up = false;
    await session.rate("again");
    server.up = true;
    await session.refresh();
    const returning = session.getState().queue.find(({ card }) => card.id === "a");
    expect(returning?.previewIntervals.good).toBe("");
  });

  it("keeps a card rated during a refresh out of the saved copy", async () => {
    const session = await open();
    const stale = await answer("/api/fsrs/cards");
    let arrive = () => {};
    vi.mocked(fetch).mockImplementationOnce(
      () => new Promise<Response>((resolve) => { arrive = () => resolve(stale); }),
    );
    const refreshing = session.refresh();
    await session.rate("good");
    arrive();
    await refreshing;
    expect([...stores.dueCards.keys()].sort()).toEqual([`${USER}:b`, `${USER}:c`]);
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

  it("shows a corrected word on a forgotten card that isn't due yet", async () => {
    const session = await open();
    await session.rate("again");
    session.replaceWord({ id: "word-a", term: "fixed" } as VocabItemDto);
    await session.refresh();
    const card = session.getState().queue.find((entry) => entry.card.id === "a");
    expect(card?.vocab?.term).toBe("fixed");
  });

  it("keeps a correction made while the cards or a rating were on their way", async () => {
    const word = (term: string, updatedAt: string) => ({ id: "word-a", term, updatedAt }) as VocabItemDto;
    server.due = [{ ...view("a"), vocab: word("old", "2026-01-01T00:00:00.000Z") }, view("b")];
    const session = await open();
    const fixed = word("fixed", "2026-01-02T00:00:00.000Z");
    const shownTerm = () => session.getState().queue.find(({ card }) => card.id === "a")?.vocab?.term;

    const refreshing = session.refresh();
    session.replaceWord(fixed);
    await refreshing;
    expect(shownTerm()).toBe("fixed");

    const rating = session.rate("again");
    session.replaceWord({ ...fixed, term: "fixed again" });
    await rating;
    expect(shownTerm()).toBe("fixed again");
  });

  it("leaves the time away from the card out of its study time", async () => {
    const session = await open();
    vi.advanceTimersByTime(4_000);
    session.setPaused(true);
    vi.advanceTimersByTime(200_000);
    session.setPaused(false);
    vi.advanceTimersByTime(3_000);
    await session.rate("good");
    const review = vi.mocked(fetch).mock.calls.find(([url]) => url === "/api/fsrs/review");
    const { durationMs } = JSON.parse(String(review?.[1]?.body));
    expect(durationMs).toBeGreaterThanOrEqual(7_000);
    expect(durationMs).toBeLessThan(20_000);
  });
});
