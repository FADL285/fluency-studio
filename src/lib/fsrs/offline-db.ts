import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { FsrsDueCardView, FsrsRatingKey } from "@/lib/types/domain";

export interface CachedDueCardRecord {
  id: string;
  view: FsrsDueCardView;
  cachedAt: string;
}

export interface PendingOfflineReview {
  id: string;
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

/**
 * Caches the latest due FSRS deck in IndexedDB so offline reviews still work cleanly.
 */
export async function cacheDueCards(cards: FsrsDueCardView[]): Promise<void> {
  const db = await getOfflineDb();
  if (!db) return;

  const tx = db.transaction("dueCards", "readwrite");
  await tx.store.clear();
  const cachedAt = new Date().toISOString();
  for (const view of cards) {
    await tx.store.put({
      id: view.card.id,
      view,
      cachedAt,
    });
  }
  await tx.done;
}

/**
 * Reads cached due FSRS cards when the network is unavailable.
 */
export async function getCachedDueCards(): Promise<FsrsDueCardView[]> {
  const db = await getOfflineDb();
  if (!db) return [];

  const records = await db.getAll("dueCards");
  return records.map((record) => record.view);
}

/**
 * Queues a review locally while offline so it can be replayed idempotently on reconnect.
 */
export async function enqueueOfflineReview(
  input: Omit<PendingOfflineReview, "id"> & { id?: string },
): Promise<PendingOfflineReview> {
  const record: PendingOfflineReview = {
    id: input.id ?? `${input.cardId}:${input.reviewedAt}`,
    cardId: input.cardId,
    rating: input.rating,
    reviewedAt: input.reviewedAt,
    ...(input.durationMs !== undefined ? { durationMs: input.durationMs } : {}),
  };

  const db = await getOfflineDb();
  if (!db) return record;

  await db.put("pendingReviews", record);
  return record;
}

/**
 * Lists all queued offline reviews awaiting sync.
 */
export async function getPendingOfflineReviews(): Promise<PendingOfflineReview[]> {
  const db = await getOfflineDb();
  if (!db) return [];
  return db.getAll("pendingReviews");
}

/**
 * Removes synced offline review entries from IndexedDB by ID.
 */
export async function clearPendingOfflineReviews(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await getOfflineDb();
  if (!db) return;

  const tx = db.transaction("pendingReviews", "readwrite");
  for (const id of ids) {
    await tx.store.delete(id);
  }
  await tx.done;
}

/**
 * Replays queued offline reviews to `/api/fsrs/sync` and clears confirmed entries.
 */
export async function syncPendingReviews(
  endpoint = "/api/fsrs/sync",
): Promise<{ syncedCount: number; failedCount: number }> {
  const pending = await getPendingOfflineReviews();
  if (pending.length === 0) {
    return { syncedCount: 0, failedCount: 0 };
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviews: pending }),
    });

    if (!response.ok) {
      return { syncedCount: 0, failedCount: pending.length };
    }

    await clearPendingOfflineReviews(pending.map((item) => item.id));
    return { syncedCount: pending.length, failedCount: 0 };
  } catch {
    return { syncedCount: 0, failedCount: pending.length };
  }
}
