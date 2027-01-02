"use client";

import * as React from "react";

function subscribe(onChange: () => void): () => void {
  const viewport = window.visualViewport;
  viewport?.addEventListener("resize", onChange);
  viewport?.addEventListener("scroll", onChange);
  return () => {
    viewport?.removeEventListener("resize", onChange);
    viewport?.removeEventListener("scroll", onChange);
  };
}

function keyboardHeight(): number {
  const viewport = window.visualViewport;
  if (!viewport || viewport.scale > 1) return 0;
  const covered = Math.round(window.innerHeight - viewport.height - viewport.offsetTop);
  // Smaller changes are the browser's own bars.
  return covered > 60 ? covered : 0;
}

/**
 * How many pixels the on-screen keyboard covers, so a sheet with a text box can sit above it.
 * Worked out from the screen each time: the drawer's own handling counts keyboard openings, and
 * a missed one left the sheet half way up with an empty space below it.
 */
export function useKeyboardSpace(): number {
  return React.useSyncExternalStore(subscribe, keyboardHeight, () => 0);
}
