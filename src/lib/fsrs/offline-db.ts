import { withoutPlaceholders } from "@/lib/ai/placeholder";
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { FsrsDueCardView, FsrsRatingKey, VocabItemDto } from "@/lib/types/domain";

interface CachedDueCardRecord {
  id: string;
  userId?: string;
  view: FsrsDueCardView;
  cachedAt: string;
}

export interface PendingOfflineReview {
  id: string;
  userId?: string;
  cardId: string;
  rating: FsrsRatingKey;
  reviewedAt: string;
  durationMs?: number;
}

interface FluencyOfflineDbSchema extends DBSchema {
  dueCards: {
    key: string;
    value: CachedDueCardRecord;
  };
  pendingReviews: {
    key: string;
    value: PendingOfflineReview;
  };
}

const DB_NAME = "fluency-studio-offline";
const DB_VERSION = 1;

function isIndexedDbAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

let dbPromise: Promise<IDBPDatabase<FluencyOfflineDbSchema>> | null = null;

async function getOfflineDb(): Promise<IDBPDatabase<FluencyOfflineDbSchema> | null> {
  if (!isIndexedDbAvailable()) return null;

  if (!dbPromise) {
    dbPromise = openDB<FluencyOfflineDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("dueCards")) {
          db.createObjectStore("dueCards", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("pendingReviews")) {
          db.createObjectStore("pendingReviews", { keyPath: "id" });
        }
      },
    });
  }

  return dbPromise;
}

const DEFAULT_USER_SCOPE = "demo-learner-local";

function normalizeUserScope(userId?: string): string {
  return userId?.trim() || DEFAULT_USER_SCOPE;
}

/** Puts a corrected word into the saved due cards, so an offline review shows the new text. */
export async function updateCachedVocab(item: VocabItemDto, userId?: string): Promise<void> {
  const db = await getOfflineDb();
  if (!db) return;

  const scope = normalizeUserScope(userId);
  const tx = db.transaction("dueCards", "readwrite");
  for (const record of await tx.store.getAll()) {
    const cached = record.view.vocab;
    // Two saves can answer out of order; keep the newer text (ISO dates sort as strings).
    if (
      (record.userId ?? DEFAULT_USER_SCOPE) === scope &&
      cached?.id === item.id &&
      cached.updatedAt <= item.updatedAt
    ) {
      await tx.store.put({ ...record, view: { ...record.view, vocab: item } });
    }
  }
  await tx.done;
}

/**
 * Caches the latest due FSRS deck in IndexedDB scoped by user so offline reviews never leak across accounts.
 */
export async function cacheDueCards(
  cards: FsrsDueCardView[],
  userId?: string,
): Promise<void> {
  const db = await getOfflineDb();
  if (!db) return;

  const scope = normalizeUserScope(userId);
  const tx = db.transaction("dueCards", "readwrite");
  const existing = await tx.store.getAll();
  for (const record of existing) {
    if ((record.userId ?? DEFAULT_USER_SCOPE) === scope) {
      await tx.store.delete(record.id);
    }
  }
  const cachedAt = new Date().toISOString();
  for (const view of cards) {
    await tx.store.put({
      id: `${scope}:${view.card.id}`,
      userId: scope,
      view,
      cachedAt,
    });
  }
  await tx.done;
}

/**
 * Drops one reviewed card from the cached due deck, leaving the rest in place.
 */
export async function removeCachedDueCard(
  cardId: string,
  userId?: string,
): Promise<void> {
  const db = await getOfflineDb();
  if (!db) return;
  await db.delete("dueCards", `${normalizeUserScope(userId)}:${cardId}`);
}

/**
 * Reads cached due FSRS cards for the given user when the network is unavailable.
 */
export async function getCachedDueCards(
  userId?: string,
): Promise<FsrsDueCardView[]> {
  const db = await getOfflineDb();
  if (!db) return [];

  const scope = normalizeUserScope(userId);
  const records = await db.getAll("dueCards");
  return records
    .filter((record) => record.userId === scope)
    // A deck cached by an older version can still hold filler explanations.
    .map(({ view }) => (view.vocab ? { ...view, vocab: withoutPlaceholders(view.vocab) } : view));
}

/**
 * Queues a review locally while offline so it can be replayed idempotently on reconnect.
 * Throws when IndexedDB is unavailable, so the caller never reports a rating as
 * queued when nothing was stored.
 */
export async function enqueueOfflineReview(
  input: Omit<PendingOfflineReview, "id"> & { id?: string },
): Promise<PendingOfflineReview> {
  const scope = normalizeUserScope(input.userId);
  const record: PendingOfflineReview = {
    id: input.id ?? `${scope}:${input.cardId}:${input.reviewedAt}`,
    userId: scope,
    cardId: input.cardId,
    rating: input.rating,
    reviewedAt: input.reviewedAt,
    ...(input.durationMs !== undefined ? { durationMs: input.durationMs } : {}),
  };

  const db = await getOfflineDb();
  // Without storage the rating would be lost: fail so the card stays on screen.
  if (!db) throw new Error("Offline storage isn't available in this browser.");

  await db.put("pendingReviews", record);
  return record;
}

/**
 * Lists all queued offline reviews awaiting sync for the specified user.
 */
export async function getPendingOfflineReviews(
  userId?: string,
): Promise<PendingOfflineReview[]> {
  const db = await getOfflineDb();
  if (!db) return [];
  const scope = normalizeUserScope(userId);
  const records = await db.getAll("pendingReviews");
  return records.filter((record) => record.userId === scope);
}

/**
 * Removes synced offline review entries from IndexedDB by ID.
 */
async function clearPendingOfflineReviews(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await getOfflineDb();
  if (!db) return;

  const tx = db.transaction("pendingReviews", "readwrite");
  for (const id of ids) {
    await tx.store.delete(id);
  }
  await tx.done;
}

export interface SyncResponsePayload {
  syncedCount?: number;
  skippedCount?: number;
  appliedIds?: string[];
  duplicateIds?: string[];
  unresolvedIds?: string[];
  failedIds?: string[];
}

/**
 * Resolves which queued review IDs are safe to clear vs. retain after `/api/fsrs/sync`.
 */
export function resolveSyncBatchIds(
  pendingIds: string[],
  payload: SyncResponsePayload | null,
): { ackedIds: string[]; unresolvedIds: string[] } {
  if (
    payload &&
    (Array.isArray(payload.appliedIds) || Array.isArray(payload.duplicateIds))
  ) {
    const ackSet = new Set([
      ...(payload.appliedIds ?? []),
      ...(payload.duplicateIds ?? []),
    ]);
    return {
      ackedIds: pendingIds.filter((id) => ackSet.has(id)),
      unresolvedIds: pendingIds.filter((id) => !ackSet.has(id)),
    };
  }

  if (
    payload &&
    (payload.skippedCount ?? 0) === 0 &&
    payload.syncedCount === pendingIds.length
  ) {
    return { ackedIds: [...pendingIds], unresolvedIds: [] };
  }

  return { ackedIds: [], unresolvedIds: [...pendingIds] };
}

/**
 * Replays queued offline reviews to `/api/fsrs/sync` and clears only acknowledged entries.
 */
export async function syncPendingReviews(
  endpoint = "/api/fsrs/sync",
  userId?: string,
): Promise<{ syncedCount: number; failedCount: number; unresolvedIds: string[] }> {
  const pending = await getPendingOfflineReviews(userId);
  if (pending.length === 0) {
    return { syncedCount: 0, failedCount: 0, unresolvedIds: [] };
  }

  const pendingIds = pending.map((item) => item.id);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviews: pending }),
    });

    if (!response.ok) {
      return {
        syncedCount: 0,
        failedCount: pending.length,
        unresolvedIds: pendingIds,
      };
    }

    const payload = (await response
      .json()
      .catch(() => null)) as SyncResponsePayload | null;
    const { ackedIds, unresolvedIds } = resolveSyncBatchIds(
      pendingIds,
      payload,
    );

    await clearPendingOfflineReviews(ackedIds);
    return {
      syncedCount: ackedIds.length,
      failedCount: unresolvedIds.length,
      unresolvedIds,
    };
  } catch {
    return {
      syncedCount: 0,
      failedCount: pending.length,
      unresolvedIds: pendingIds,
    };
  }
}
