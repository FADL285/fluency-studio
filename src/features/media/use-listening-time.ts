"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ListeningLog } from "@/lib/media/listening";
import { queryKeys } from "@/lib/query/keys";

const TICK_MS = 1_000;
/** A background tab's timer can wait a minute; a longer gap means the device was asleep, so none of it counts. */
const MAX_TICK_MS = 65_000;
/** Playing time between saves, so a crash loses little. */
const SAVE_EVERY_MS = 15_000;

/** Measures real time while `listening` is true and saves it toward the daily goal. */
export function useListeningTime(mediaId: string, listening: boolean): void {
  const queryClient = useQueryClient();
  const [log] = React.useState(() => new ListeningLog());
  const heardSinceSaveRef = React.useRef(0);
  const savedAnyRef = React.useRef(false);
  const leftPageRef = React.useRef(false);

  const refreshTotals = React.useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.me() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.progress() });
  }, [queryClient]);

  const save = React.useCallback(async () => {
    heardSinceSaveRef.current = 0;
    await Promise.all(
      log.pending().map(async (row) => {
        // keepalive lets the last save finish after the page is closed.
        const response = await fetch("/api/media/listening", {
          method: "POST",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...row, mediaId }),
        }).catch(() => null);
        if (!response?.ok) return;
        log.markSaved(row);
        savedAnyRef.current = true;
        // Today may be on screen already, also when an earlier save is the one that finished late.
        if (leftPageRef.current) refreshTotals();
      }),
    );
  }, [log, mediaId, refreshTotals]);

  // Declared before the clock below, so on leaving, the clock adds its last moment first:
  // React runs cleanups in order, and this one saves a microtask later.
  React.useEffect(() => {
    leftPageRef.current = false;
    const onHide = () => {
      if (document.visibilityState === "hidden") void save();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      leftPageRef.current = true;
      if (savedAnyRef.current) refreshTotals();
      void Promise.resolve().then(save);
    };
  }, [refreshTotals, save]);

  React.useEffect(() => {
    if (!listening) return;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      const heard = now - last;
      last = now;
      if (heard > MAX_TICK_MS) return;
      log.add(heard);
      heardSinceSaveRef.current += heard;
      if (heardSinceSaveRef.current >= SAVE_EVERY_MS) void save();
    };
    const timer = setInterval(tick, TICK_MS);
    return () => {
      clearInterval(timer);
      tick();
    };
  }, [listening, log, save]);
}
