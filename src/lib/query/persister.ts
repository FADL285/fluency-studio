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

export function createQueryPersister() {
  return createAsyncStoragePersister({
    storage: idbStorage,
    key: QUERY_CACHE_KEY,
    throttleTime: 1000,
  });
}

/** Removes the persisted query cache (used on sign-out). */
export function removePersistedQueryCache(): Promise<void> {
  return idbStorage.removeItem(QUERY_CACHE_KEY);
}
