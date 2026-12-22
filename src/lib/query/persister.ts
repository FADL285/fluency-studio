import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { openDB, type IDBPDatabase } from "idb";
import { clearOfflinePages } from "@/lib/offline/page-cache";

const DB_NAME = "fluency-studio-query-cache";
const STORE = "kv";
const QUERY_CACHE_KEY = "fluency-query-cache";

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> | null {
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") return null;
  dbPromise ??= openDB(DB_NAME, 1, {
    upgrade(db) {
      db.createObjectStore(STORE);
    },
  }).catch((err: unknown) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

/** IndexedDB-backed storage; every failure degrades to "no cache" instead of breaking the app. */
const idbStorage = {
  async getItem(key: string): Promise<string | null> {
    try {
      const db = await getDb();
      return ((await db?.get(STORE, key)) as string | undefined) ?? null;
    } catch {
      return null;
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    try {
      await (await getDb())?.put(STORE, value, key);
    } catch {
      // Quota or private mode: skip persisting.
    }
  },
  async removeItem(key: string): Promise<void> {
    try {
      await (await getDb())?.delete(STORE, key);
    } catch {
      // Nothing to remove.
    }
  },
};

// Bumped by every wipe. A persister only writes while its generation is current, so a
// throttled write still queued from before sign-out can never land after the wipe.
let generation = 0;

export function createQueryPersister() {
  const own = generation;
  return createAsyncStoragePersister({
    storage: {
      getItem: idbStorage.getItem,
      removeItem: idbStorage.removeItem,
      setItem: (key: string, value: string) =>
        own === generation ? idbStorage.setItem(key, value) : Promise.resolve(),
    },
    key: QUERY_CACHE_KEY,
    throttleTime: 1000,
  });
}

/** Stops every persister created so far in this tab from writing again. */
export function stopQueryPersisting(): void {
  generation += 1;
}

/**
 * Removes the persisted query cache (sign-out, 401) and stops every existing persister from
 * writing again. With `buster`, only a snapshot saved under that label is removed, so a tab
 * that finds out late about an account change never erases the new account's snapshot.
 * If the entry cannot be deleted, the whole cache database is deleted instead.
 * Resolves false only if both fail.
 */
export async function removePersistedQueryCache(options?: { buster?: string }): Promise<boolean> {
  stopQueryPersisting();
  const buster = options?.buster;
  // The pages saved for offline use hold the same data, saved under the same label.
  const [pages, snapshot] = await Promise.all([clearOfflinePages(buster), removeSnapshot(buster)]);
  return pages && snapshot;
}

async function removeSnapshot(buster: string | undefined): Promise<boolean> {
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") return true;
  try {
    const db = await getDb();
    if (!db) return true;
    if (buster === undefined) {
      await db.delete(STORE, QUERY_CACHE_KEY);
      return true;
    }
    // Read, compare and delete in one transaction, so a snapshot another tab writes in
    // between is never deleted on the strength of an older label.
    const tx = db.transaction(STORE, "readwrite");
    const saved = (await tx.store.get(QUERY_CACHE_KEY)) as string | undefined;
    if (saved && snapshotBuster(saved) === buster) await tx.store.delete(QUERY_CACHE_KEY);
    await tx.done;
    return true;
  } catch {
    // Only a full sign-out may fall back to deleting everything; a scoped cleanup must
    // not take another account's snapshot with it.
    return buster === undefined ? deleteWholeCacheDb() : false;
  }
}

function snapshotBuster(saved: string): string | null {
  try {
    const parsed = JSON.parse(saved) as { buster?: unknown };
    return typeof parsed.buster === "string" ? parsed.buster : null;
  } catch {
    return null;
  }
}

function deleteWholeCacheDb(): Promise<boolean> {
  // An open connection in this tab would block the delete: close it first.
  const pending = dbPromise;
  dbPromise = null;
  void pending?.then((db) => db.close(), () => undefined);
  return new Promise((resolve) => {
    const request = window.indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve(true);
    request.onerror = () => resolve(false);
    request.onblocked = () => resolve(false);
  });
}
