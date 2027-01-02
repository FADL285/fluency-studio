// @env browser
import {
  cacheDueCards,
  enqueueOfflineReview,
  getCachedDueCards,
  getPendingOfflineReviews,
  removeCachedDueCard,
  syncPendingReviews,
  type PendingOfflineReview,
} from "@/lib/fsrs/offline-db";
import { DEFAULT_REVIEW_SETTINGS, rememberDeviceTimeZone } from "@/lib/fsrs/daily-limit";
import { needsTeaching } from "@/lib/fsrs/teach-first";
import type { FsrsDueCardView, FsrsRatingKey, VocabItemDto } from "@/lib/types/domain";

export interface FsrsReviewScope {
  lessonId?: string;
  courseId?: string;
}

interface ReviewSessionState {
  /** The card on screen, or null while loading, on a break or when the queue is done. */
  current: FsrsDueCardView | null;
  /** Between chunks: cards are left, but the learner gets a break screen first. */
  onBreak: boolean;
  queue: FsrsDueCardView[];
  /** The card on screen was forgotten earlier in this session and is back for another try. */
  isRetry: boolean;
  /** The card on screen is new: it is taught now and asked a few cards later. */
  isLesson: boolean;
  /** Times the card on screen was answered, with answers the server hasn't counted yet. */
  timesAnswered: number;
  /** Goes up with each rating or lesson, so a card that comes straight back still counts as a new one. */
  turn: number;
  flipped: boolean;
  loading: boolean;
  loadError: string | null;
  submitting: boolean;
  syncing: boolean;
  online: boolean;
  /** Reviews kept on this device until the server takes them. */
  pendingCount: number;
  /** The queue came from this device's saved copy. */
  offlineCopy: boolean;
  practiceAll: boolean;
  completedCount: number;
  chunkDone: number;
  chunkTotal: number;
  sessionSize: number;
  /** All cards the learner owns; null while unknown (e.g. offline copy). */
  deckSize: number | null;
  /** Due new cards the daily limit held back for the next days. */
  newHeldBack: number;
  newCardsPerDay: number | null;
  scopeLabel: string | null;
}

export type ReviewNotice = { kind: "success" | "info" | "warning" | "error"; text: string };

export interface ReviewSessionOptions {
  userId: string;
  scope?: FsrsReviewScope;
  onNotice: (notice: ReviewNotice) => void;
  /** Reviews were saved or queued, so other screens' study data is out of date. */
  onStudyDataChanged: () => void;
}

export interface ReviewSession {
  subscribe: (listener: () => void) => () => void;
  getState: () => ReviewSessionState;
  /** Loads the cards and keeps waiting reviews retried until the returned function is called. */
  start: () => () => void;
  /** Starts over with the due cards, or every card. Sends waiting offline reviews first. */
  load: (practiceAll?: boolean) => Promise<void>;
  /** Brings in cards saved or changed elsewhere without losing the learner's place. */
  refresh: () => Promise<void>;
  flip: (flipped?: boolean) => void;
  /** The learner has read the new card on screen: ask about it a few cards later. */
  finishLesson: () => void;
  rate: (rating: FsrsRatingKey) => Promise<void>;
  /** The learner asked to send the waiting reviews now. */
  syncNow: () => Promise<void>;
  setOnline: (online: boolean) => void;
  startNextChunk: () => void;
  /** The card is out of sight while paused: that time is not study time. */
  setPaused: (paused: boolean) => void;
  /** Shows a corrected word in place. */
  replaceWord: (item: VocabItemDto) => void;
}

const SESSION_SIZE_STORAGE_KEY = "fs_review_session_size";
/** Other cards shown before a taught or forgotten one is asked, when that many are left. */
const CARDS_BETWEEN = 4;
const FIRST_RETRY_MS = 30_000;
const MAX_RETRY_MS = 5 * 60_000;

function readSavedSessionSize(): number | null {
  try {
    const value = Number(window.localStorage.getItem(SESSION_SIZE_STORAGE_KEY));
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function saveSessionSize(size: number): void {
  try {
    window.localStorage.setItem(SESSION_SIZE_STORAGE_KEY, String(size));
  } catch {
    // Storage may be unavailable (private mode); the size still applies this visit.
  }
}

const reviews = (count: number): string => `${count} offline review${count === 1 ? "" : "s"}`;

type Snapshot =
  | { status: "error"; error: string }
  | { status: "offline"; cards: FsrsDueCardView[] }
  | {
      status: "ok";
      cards: FsrsDueCardView[];
      userId?: string;
      details: Pick<
        ReviewSessionState,
        "deckSize" | "newHeldBack" | "newCardsPerDay" | "sessionSize" | "scopeLabel"
      >;
    };

async function fetchCards(
  practiceAll: boolean,
  scope: FsrsReviewScope | undefined,
): Promise<Snapshot> {
  const isScoped = Boolean(scope?.lessonId || scope?.courseId);
  const params = new URLSearchParams();
  if (practiceAll) params.set("includeAll", "true");
  if (scope?.lessonId) params.set("lessonId", scope.lessonId);
  else if (scope?.courseId) params.set("courseId", scope.courseId);

  try {
    rememberDeviceTimeZone();
    const response = await fetch(`/api/fsrs/cards${params.size > 0 ? `?${params}` : ""}`);
    if (response.status === 401 || response.status === 403) {
      return { status: "error", error: "Sign in to load your review cards." };
    }
    if (isScoped && response.status === 404) {
      return { status: "error", error: "This lesson or course doesn't exist anymore." };
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = (await response.json()) as {
      userId?: string;
      dueCards?: FsrsDueCardView[];
      totalCards?: number;
      scopeLabel?: string;
      newHeldBack?: number;
      newCardsPerDay?: number;
      sessionSize?: number;
    };
    return {
      status: "ok",
      cards: data.dueCards ?? [],
      userId: data.userId,
      details: {
        deckSize: data.totalCards ?? null,
        newHeldBack: data.newHeldBack ?? 0,
        newCardsPerDay: data.newCardsPerDay ?? null,
        sessionSize: data.sessionSize ?? DEFAULT_REVIEW_SETTINGS.sessionSize,
        scopeLabel: data.scopeLabel ?? null,
      },
    };
  } catch {
    // The saved copy holds the full due queue, so it can't stand in for one lesson.
    return isScoped
      ? {
          status: "error",
          error: "Couldn't load these cards. Check your connection and try again.",
        }
      : { status: "offline", cards: [] };
  }
}

/** Shown while the server hasn't said what each rating would give. */
const UNKNOWN_INTERVALS: FsrsDueCardView["previewIntervals"] = { again: "", hard: "", good: "", easy: "" };

/** The card with its new schedule, or without the old times when the server hasn't answered (offline). */
async function reviewedView(
  view: FsrsDueCardView,
  response: Response | null,
): Promise<FsrsDueCardView> {
  const body = (response?.ok ? await response.json().catch(() => null) : null) as Partial<
    Pick<FsrsDueCardView, "card" | "previewIntervals">
  > | null;
  return body?.card && body.previewIntervals
    ? { ...view, card: body.card, previewIntervals: body.previewIntervals }
    : { ...view, previewIntervals: UNKNOWN_INTERVALS };
}

/**
 * One learner's review session: the queue, its short chunks, and the reviews waiting on this
 * device. Holds no React, so the rules can be tested without a screen.
 *
 * - A rating the server didn't take is queued, then sent on the next load, when the
 *   connection returns, or by a retry that waits longer each time.
 * - A card's ratings reach the server in the order they were made: while one waits here, the
 *   card's next ones wait behind it.
 * - A forgotten card (Again) comes back a few cards later, until the learner remembers it once.
 *   Only then does it count as done.
 * - A new word or rule is taught first and asked a few cards later. Its first rating is the
 *   answer to that question; the lesson itself is not a review.
 * - Only `load` starts the session over. Anything that happens during a review goes through
 *   `refresh`, which keeps the card on screen, the progress and the practice mode.
 */
export function createReviewSession(options: ReviewSessionOptions): ReviewSession {
  const { userId, scope, onNotice, onStudyDataChanged } = options;
  const isScoped = Boolean(scope?.lessonId || scope?.courseId);
  const listeners = new Set<() => void>();
  /**
   * Rated in this session, with the number of that rating: a card list fetched before the
   * rating must not bring them back.
   */
  const ratedIds = new Map<string, number>();
  let ratingCount = 0;
  let knownPending: PendingOfflineReview[] = [];
  /** Forgotten in this session and not remembered since. */
  const retryIds = new Set<string>();
  /** Taught in this session, with the time the learner spent reading each. */
  const taught = new Map<string, number>();
  /** For cards forgotten in this session: how often each was answered, sent or not. */
  const answered = new Map<string, number>();

  let state: ReviewSessionState = {
    current: null,
    onBreak: false,
    queue: [],
    isRetry: false,
    isLesson: false,
    timesAnswered: 0,
    turn: 0,
    flipped: false,
    loading: true,
    loadError: null,
    submitting: false,
    syncing: false,
    // Same on the server and in the browser's first render; `start` reads the real value.
    online: true,
    pendingCount: 0,
    offlineCopy: false,
    practiceAll: false,
    completedCount: 0,
    chunkDone: 0,
    chunkTotal: 0,
    sessionSize: DEFAULT_REVIEW_SETTINGS.sessionSize,
    deckSize: null,
    newHeldBack: 0,
    newCardsPerDay: null,
    scopeLabel: null,
  };
  let shownAt = Date.now();
  let pausedAt: number | null = null;
  let loadSeq = 0;
  let started = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let retryDelay = FIRST_RETRY_MS;
  let sending: ReturnType<typeof syncPendingReviews> | null = null;

  function timesAnswered({ card }: FsrsDueCardView): number {
    return Math.max(card.reps, answered.get(card.id) ?? 0);
  }

  function update(patch: Partial<ReviewSessionState>): void {
    const next = { ...state, ...patch };
    next.onBreak = next.queue.length > 0 && next.chunkTotal > 0 && next.chunkDone >= next.chunkTotal;
    next.current = next.onBreak ? null : (next.queue[0] ?? null);
    next.isRetry = next.current !== null && retryIds.has(next.current.card.id);
    next.isLesson = next.current !== null && needsTeaching(next.current.card) && !taught.has(next.current.card.id);
    next.timesAnswered = next.current ? timesAnswered(next.current) : 0;
    if (next.current?.card.id !== state.current?.card.id || next.turn !== state.turn) {
      next.flipped = false;
      shownAt = Date.now();
    }
    state = next;
    for (const listener of listeners) listener();
  }

  /** The reviews waiting on this device, or the last ones known when they can't be read. */
  async function readPending(): Promise<PendingOfflineReview[]> {
    knownPending = await getPendingOfflineReviews(userId).catch(() => knownPending);
    return knownPending;
  }

  async function refreshPendingCount(): Promise<void> {
    update({ pendingCount: (await readPending()).length });
  }

  function scheduleRetry(): void {
    clearTimeout(retryTimer);
    if (!started || !state.online || state.pendingCount === 0) return;
    retryTimer = setTimeout(() => void sendInBackground(), retryDelay);
    retryDelay = Math.min(retryDelay * 2, MAX_RETRY_MS);
  }

  /** Sends the waiting reviews and says what happened. Calls made meanwhile share one request. */
  async function send(): ReturnType<typeof syncPendingReviews> {
    if (sending) return sending;
    update({ syncing: true });
    sending = syncPendingReviews("/api/fsrs/sync", userId);
    try {
      const result = await sending;
      await refreshPendingCount();
      if (result.syncedCount > 0) {
        onNotice(
          result.failedCount > 0
            ? {
                kind: "warning",
                text: `Synced ${reviews(result.syncedCount)}. ${result.failedCount} will be tried again.`,
              }
            : { kind: "success", text: `Synced ${reviews(result.syncedCount)}.` },
        );
        onStudyDataChanged();
      }
      if (result.droppedCount > 0) {
        removeDeletedCards(result.droppedCardIds);
        onNotice({
          kind: "info",
          text: `Removed ${reviews(result.droppedCount)} of cards that no longer exist.`,
        });
      }
      if (result.failedCount === 0) retryDelay = FIRST_RETRY_MS;
      scheduleRetry();
      return result;
    } finally {
      sending = null;
      update({ syncing: false });
    }
  }

  function removeDeletedCards(cardIds: string[]): void {
    for (const id of cardIds) retryIds.delete(id);
    const queue = state.queue.filter(({ card }) => !cardIds.includes(card.id));
    if (queue.length === state.queue.length) return;
    update({ queue, chunkTotal: Math.min(state.chunkTotal, state.chunkDone + queue.length) });
  }

  async function sendInBackground(): Promise<void> {
    if (!state.online) return;
    const { syncedCount } = await send();
    if (syncedCount > 0 || state.offlineCopy) await refresh();
  }

  /** The cards to review, without the ones whose rating is still waiting on this device. */
  async function readCards(practiceAll: boolean): Promise<Snapshot> {
    const ratingsBefore = ratingCount;
    const snapshot = await fetchCards(practiceAll, scope);
    if (snapshot.status === "error") return snapshot;
    if (snapshot.status === "offline") {
      return { ...snapshot, cards: await getCachedDueCards(userId).catch(() => []) };
    }
    // Another account signed in from a second tab: a rating here would go to the wrong one.
    if (snapshot.userId && snapshot.userId !== userId) {
      return { status: "error", error: "Another account signed in on this browser. Reload the page to see its cards." };
    }
    if (practiceAll) return snapshot;
    const waiting = new Set((await readPending()).map((review) => review.cardId));
    const cards = snapshot.cards.filter(({ card }) => !waiting.has(card.id));
    if (!isScoped && snapshot.userId === userId) {
      // A card rated while the list was on its way is done, whatever the list says.
      const stillDue = cards.filter(({ card }) => (ratedIds.get(card.id) ?? 0) <= ratingsBefore);
      await cacheDueCards(stillDue, userId).catch(() => undefined);
    }
    return { ...snapshot, cards };
  }

  async function load(practiceAll = false): Promise<void> {
    const seq = ++loadSeq;
    update({ loading: true, practiceAll });
    await refreshPendingCount();
    // First, so the cards come back with these reviews counted.
    if (state.online && state.pendingCount > 0) await send();
    const snapshot = await readCards(practiceAll);
    if (seq !== loadSeq) return;

    const cards = snapshot.status === "error" ? [] : snapshot.cards;
    const details =
      snapshot.status === "ok"
        ? snapshot.details
        : { deckSize: null, sessionSize: readSavedSessionSize() ?? state.sessionSize };
    if (snapshot.status === "ok") saveSessionSize(details.sessionSize);
    ratedIds.clear();
    retryIds.clear();
    taught.clear();
    answered.clear();
    shownAt = Date.now();
    update({
      ...details,
      queue: cards,
      loadError: snapshot.status === "error" ? snapshot.error : null,
      offlineCopy: snapshot.status === "offline",
      chunkTotal: Math.min(details.sessionSize, cards.length),
      chunkDone: 0,
      completedCount: 0,
      flipped: false,
      loading: false,
    });
  }

  async function refresh(): Promise<void> {
    // A load in progress brings the same cards.
    if (state.loading) return;
    const seq = ++loadSeq;
    const snapshot = await readCards(state.practiceAll);
    const unsent = new Set((await readPending()).map((review) => review.cardId));
    if (seq !== loadSeq || snapshot.status !== "ok") return;

    const fresh = new Map(snapshot.cards.map((view) => [view.card.id, view]));
    const shown = state.queue[0];
    const kept = state.queue
      // A forgotten card may not be due for another minute, and a taught one may be over today's
      // limit by now, but their question still belongs here.
      .filter(
        (view) =>
          view === shown || fresh.has(view.card.id) || retryIds.has(view.card.id) || taught.has(view.card.id),
      )
      .map((view) => {
        const listed = fresh.get(view.card.id);
        if (!listed) return view;
        // The list can also be from before a correction made here.
        const latest =
          view.vocab && listed.vocab && view.vocab.updatedAt > listed.vocab.updatedAt
            ? { ...listed, vocab: view.vocab }
            : listed;
        // The list can be from before the card's last rating: then only its text is news.
        return unsent.has(view.card.id) || latest.card.reps < view.card.reps
          ? { ...latest, card: view.card, previewIntervals: view.previewIntervals }
          : latest;
      });
    const keptIds = new Set(kept.map(({ card }) => card.id));
    const added = snapshot.cards.filter(({ card }) => !keptIds.has(card.id) && !ratedIds.has(card.id));
    const queue = [...kept, ...added];
    const { sessionSize } = snapshot.details;
    saveSessionSize(sessionSize);
    update({
      ...snapshot.details,
      queue,
      loadError: null,
      offlineCopy: false,
      // A break already reached stays; otherwise the chunk grows with the cards, up to its size.
      chunkTotal: state.onBreak
        ? state.chunkTotal
        : Math.min(Math.max(sessionSize, state.chunkTotal), state.chunkDone + queue.length),
    });
  }

  /** The queue with this card a few places down, but before the break: a session must not end on it. */
  function queueWithLater(view: FsrsDueCardView): FsrsDueCardView[] {
    const queue = state.queue.filter(({ card }) => card.id !== view.card.id);
    const othersInChunk = Math.max(0, state.chunkTotal - state.chunkDone - 1);
    queue.splice(Math.min(CARDS_BETWEEN, othersInChunk), 0, view);
    return queue;
  }

  function finishLesson(): void {
    const { current, isLesson } = state;
    if (!current || !isLesson) return;
    taught.set(current.card.id, Date.now() - shownAt);
    update({ queue: queueWithLater(current), turn: state.turn + 1 });
  }

  async function rate(rating: FsrsRatingKey): Promise<void> {
    const { current } = state;
    if (!current || state.isLesson || state.submitting) return;
    update({ submitting: true });

    const cardId = current.card.id;
    const durationMs = Math.max(500, Math.min(300_000, Date.now() - shownAt + (taught.get(cardId) ?? 0)));
    // One time for this rating, online or queued, so the server can tell a retry apart.
    const reviewedAt = new Date().toISOString();

    try {
      let response: Response | null = null;
      // Sent now, this rating would overtake one of the same card that still waits here.
      const waitsBehind = (await readPending()).some((review) => review.cardId === cardId);
      if (state.online && !waitsBehind) {
        response = await fetch("/api/fsrs/review", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cardId, rating, durationMs, reviewedAt }),
        }).catch(() => null);
      }

      if (response?.status === 404) {
        onNotice({ kind: "info", text: "This card was deleted, so it was skipped." });
      } else if (response && !response.ok && response.status < 500) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        onNotice({ kind: "error", text: body?.error || "Could not record review." });
        return;
      } else if (!response?.ok) {
        try {
          const saved = await enqueueOfflineReview({ userId, cardId, rating, reviewedAt, durationMs });
          knownPending = [...knownPending, saved];
        } catch {
          // Neither the server nor this device took the review: keep the card to rate again.
          onNotice({
            kind: "error",
            text: "Could not save this review. Check your connection and try again.",
          });
          return;
        }
        await refreshPendingCount();
        if (!waitsBehind) {
          onNotice({
            kind: "info",
            text: "Saved to offline queue — will sync automatically online.",
          });
        }
        scheduleRetry();
      }

      const isGone = response?.status === 404;
      const comesBack = rating === "again" && !isGone;
      const reviewed = comesBack ? await reviewedView(current, response) : current;
      // No waiting from here to the update: a refresh in between would be lost.
      ratedIds.set(cardId, ++ratingCount);
      // Reading time counts once, with the first answer.
      if (taught.has(cardId)) taught.set(cardId, 0);
      if (comesBack) {
        retryIds.add(cardId);
        answered.set(cardId, timesAnswered(current) + 1);
      } else retryIds.delete(cardId);
      // The word may have been corrected while the rating was on its way.
      const vocab = state.queue.find(({ card }) => card.id === cardId)?.vocab ?? reviewed.vocab;
      const queue = comesBack
        ? queueWithLater({ ...reviewed, vocab })
        : state.queue.filter(({ card }) => card.id !== cardId);
      const counted = isGone || comesBack ? 0 : 1;
      update({
        queue,
        turn: state.turn + 1,
        completedCount: state.completedCount + counted,
        chunkDone: state.chunkDone + counted,
        chunkTotal: isGone
          ? Math.min(state.chunkTotal, state.chunkDone + queue.length)
          : state.chunkTotal,
      });
      // The review is already recorded; a browser storage failure must not block the next card.
      await removeCachedDueCard(cardId, userId).catch(() => undefined);
      onStudyDataChanged();
    } finally {
      update({ submitting: false });
    }
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getState: () => state,
    start() {
      started = true;
      update({ online: navigator.onLine });
      void load();
      return () => {
        started = false;
        clearTimeout(retryTimer);
      };
    },
    load,
    refresh,
    flip: (flipped = !state.flipped) => {
      if (!state.isLesson) update({ flipped });
    },
    finishLesson,
    rate,
    async syncNow() {
      const { syncedCount, droppedCount, failedCount } = await send();
      if (syncedCount > 0) await refresh();
      else if (failedCount > 0) {
        onNotice({ kind: "error", text: `${reviews(failedCount)} could not be synced yet.` });
      } else if (droppedCount === 0) {
        onNotice({ kind: "success", text: "Offline queue is already up to date." });
      }
    },
    setOnline(online) {
      if (online === state.online) return;
      update({ online });
      retryDelay = FIRST_RETRY_MS;
      if (online) void sendInBackground();
      else clearTimeout(retryTimer);
    },
    startNextChunk() {
      shownAt = Date.now();
      update({ chunkTotal: Math.min(state.sessionSize, state.queue.length), chunkDone: 0 });
    },
    setPaused(paused) {
      if (paused === (pausedAt !== null)) return;
      // A card that came up during the pause starts when it is seen.
      if (pausedAt !== null) shownAt += Date.now() - Math.max(pausedAt, shownAt);
      pausedAt = paused ? Date.now() : null;
    },
    replaceWord(item) {
      update({
        queue: state.queue.map((view) =>
          view.vocab?.id === item.id ? { ...view, vocab: item } : view,
        ),
      });
    },
  };
}
