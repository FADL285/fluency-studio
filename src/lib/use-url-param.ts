"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";

/** One value kept in the page's address, so Back and a reload return to it. Adds no Back step. */
export function useUrlParam(name: string): [string | null, (value: string) => void] {
  const value = useSearchParams().get(name);
  const setValue = React.useCallback(
    (next: string) => {
      const url = new URL(window.location.href);
      url.searchParams.set(name, next);
      window.history.replaceState(null, "", url);
    },
    [name],
  );
  return [value, setValue];
}
