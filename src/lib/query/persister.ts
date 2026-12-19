import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { openDB, type IDBPDatabase } from "idb";

const DB_NAME = "fluency-studio-query-cache";
const STORE = "kv";
export const QUERY_CACHE_KEY = "fluency-query-cache";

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

/**
 * Removes the persisted query cache (sign-out, 401) and stops every existing persister from
 * writing again. If the entry cannot be deleted, the whole cache database is deleted instead.
 * Resolves false only if both fail.
 */
export async function removePersistedQueryCache(): Promise<boolean> {
  generation += 1;
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") return true;
  try {
    const db = await getDb();
    await db?.delete(STORE, QUERY_CACHE_KEY);
    return true;
  } catch {
    return deleteWholeCacheDb();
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
