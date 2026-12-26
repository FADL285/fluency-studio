"use client";

import * as React from "react";
import {
  QueryClient,
  defaultShouldDehydrateQuery,
  type Query,
  onlineManager,
} from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { HttpError } from "./fetch-json";
import { PERSISTED_QUERY_ROOTS, STUDY_DATA_ROOTS, queryKeys } from "./keys";
import {
  createQueryPersister,
  removePersistedQueryCache,
  stopQueryPersisting,
} from "./persister";

/** Bump when a persisted response shape changes, so old device caches are dropped. */
const CACHE_VERSION = "2";
const DAY_MS = 24 * 60 * 60 * 1000;
/** Set by each signed-in app tab, so other tabs learn when this browser changes account. */
export const ACTIVE_USER_KEY = "fluency:active-user";

/** Label of a user's on-device snapshot: restore ignores a snapshot with another label. */
export function cacheBuster(userId: string): string {
  return `${CACHE_VERSION}:${userId}`;
}

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Fresh for 30s: tab switches reuse data; older data is shown at once and refreshed behind it.
        staleTime: 30_000,
        // Must be at least the persister's maxAge, or restored entries are dropped right away.
        gcTime: DAY_MS,
        refetchOnWindowFocus: true,
        // Always try the request: cached data still shows offline, and a first load with no
        // cache fails with an error the screen can show, instead of pausing until online.
        networkMode: "always",
        retry: (failureCount, error) =>
          !(error instanceof HttpError && error.status >= 400 && error.status < 500) &&
          failureCount < 2,
      },
    },
  });
}

export function shouldPersistQuery(query: Query): boolean {
  const root = query.queryKey[0];
  if (typeof root !== "string" || !PERSISTED_QUERY_ROOTS.has(root)) return false;
  // A failed background refresh (e.g. offline) keeps its last good data on the device;
  // a query that never succeeded has nothing worth saving.
  return defaultShouldDehydrateQuery(query) || (query.state.status === "error" && query.state.data !== undefined);
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof HttpError && error.status === 401;
}

export function invalidateStudyData(client: QueryClient): Promise<void> {
  return Promise.all(
    STUDY_DATA_ROOTS.map((root) => client.invalidateQueries({ queryKey: [root] })),
  ).then(() => undefined);
}

/**
 * Client data cache for the signed-in app. Entries persist in IndexedDB per user,
 * so reopening the PWA draws the last known data immediately and refreshes it in the background.
 */
export function QueryProvider({
  userId,
  onUnauthorized,
  children,
}: {
  userId: string;
  /** Called once when any query gets a 401, after this device's cached data is dropped. */
  onUnauthorized?: () => void;
  children: React.ReactNode;
}) {
  const [client] = React.useState(makeQueryClient);
  const [persister] = React.useState(createQueryPersister);
  const onUnauthorizedRef = React.useRef(onUnauthorized);
  React.useEffect(() => {
    onUnauthorizedRef.current = onUnauthorized;
  }, [onUnauthorized]);

  React.useEffect(() => {
    // React Query assumes it starts online, so it would miss the first reconnection.
    if (!navigator.onLine) onlineManager.setOnline(false);
  }, []);

  React.useEffect(() => {
    // A 401 from any screen's query (not only the shell's) means the session is gone, even
    // when that screen still shows cached data: drop the data and leave the app once.
    let handled = false;
    return client.getQueryCache().subscribe((event) => {
      if (handled || !onUnauthorizedRef.current) return;
      if (event.type !== "updated" || event.action.type !== "error") return;
      if (!isUnauthorized(event.action.error)) return;
      handled = true;
      client.clear();
      // A 401 only proves this tab's session ended: remove this user's snapshot, not one
      // another account may have saved since.
      void removePersistedQueryCache({ buster: cacheBuster(userId) });
      onUnauthorizedRef.current();
    });
  }, [client, userId]);

  React.useEffect(() => {
    // Existing app events already announce every study-data write; map them to invalidations.
    const onStudyUpdate = () => void invalidateStudyData(client);
    const onSpeakingUpdate = () => {
      for (const queryKey of [queryKeys.me(), queryKeys.progress(), queryKeys.speakingPlan()]) {
        void client.invalidateQueries({ queryKey });
      }
    };
    const onAuthChange = () => {
      // Signed out in this browser: drop this tab's data at once, without waiting on the
      // network, then leave the app. resetQueries also clears what mounted screens show.
      void removePersistedQueryCache();
      void client.resetQueries();
      client.clear();
      onUnauthorizedRef.current?.();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === "fluency:auth-event") onAuthChange();
      // Another account opened the app in this browser: its cookie now answers this tab's
      // requests too. Stop saving at once (so its data is never filed under this user) and
      // reload as the current session. The new account's snapshot is left alone.
      if (event.key === ACTIVE_USER_KEY && event.newValue && event.newValue !== userId) {
        stopQueryPersisting();
        client.clear();
        window.location.reload();
      }
    };
    window.addEventListener("fluency:vocab-updated", onStudyUpdate);
    window.addEventListener("fluency:speaking-updated", onSpeakingUpdate);
    window.addEventListener("fluency:auth-event", onAuthChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("fluency:vocab-updated", onStudyUpdate);
      window.removeEventListener("fluency:speaking-updated", onSpeakingUpdate);
      window.removeEventListener("fluency:auth-event", onAuthChange);
      window.removeEventListener("storage", onStorage);
    };
  }, [client, userId]);

  return (
    <PersistQueryClientProvider
      client={client}
      persistOptions={{
        persister,
        maxAge: DAY_MS,
        // A different user (or cache version) on this device never sees the previous cache.
        buster: cacheBuster(userId),
        dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
      }}
    >
      {children}
    </PersistQueryClientProvider>
  );
}
