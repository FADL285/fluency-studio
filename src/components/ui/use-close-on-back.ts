"use client";

import * as React from "react";

// TypeScript's DOM types do not have these two browser APIs yet. Older browsers lack them too.
interface CloseWatcherLike {
  onclose: (() => void) | null;
  destroy(): void;
}
interface BrowserWithClosing {
  CloseWatcher?: new () => CloseWatcherLike;
  navigation?: EventTarget & { currentEntry?: { index: number } | null };
}

type Close = () => void;

/** What is open now, the one on top last. */
const openLayers: Close[] = [];

/** Browser Back while something is open: close it and stay on the page. Forward leaves as usual. */
function handleNavigate(event: Event) {
  const { navigationType, destination } = event as Event & {
    navigationType?: string;
    destination?: { index: number };
  };
  if (navigationType !== "traverse") return;
  const here = (window as unknown as BrowserWithClosing).navigation?.currentEntry?.index ?? 0;
  const isForward = (destination?.index ?? -1) > here;
  if (event.cancelable && !isForward) {
    event.preventDefault();
    openLayers.at(-1)?.();
  } else {
    // The browser leaves the page anyway, so nothing may stay open over the next one.
    for (const close of [...openLayers].reverse()) close();
  }
}

/**
 * Lets Back close a sheet or menu instead of leaving the page under it. Android's back button
 * and gesture arrive through CloseWatcher, other browsers' Back through the Navigation API.
 * Neither adds a history entry, so closing it another way leaves no extra Back step behind.
 */
export function useCloseOnBack(open: boolean, onClose: Close) {
  const close = React.useEffectEvent(onClose);

  React.useEffect(() => {
    if (!open) return;
    const { CloseWatcher, navigation } = window as unknown as BrowserWithClosing;
    const layer = () => close();

    let watcher: CloseWatcherLike | undefined;
    const watch = () => {
      if (!CloseWatcher) return;
      watcher = new CloseWatcher();
      watcher.onclose = () => {
        // A watcher works once, and a sheet that is saving may refuse to close.
        watch();
        layer();
      };
    };

    watch();
    if (openLayers.length === 0) navigation?.addEventListener("navigate", handleNavigate);
    openLayers.push(layer);
    return () => {
      watcher?.destroy();
      openLayers.splice(openLayers.indexOf(layer), 1);
      if (openLayers.length === 0) navigation?.removeEventListener("navigate", handleNavigate);
    };
  }, [open]);
}
