"use client";

import type { ProgressResponse } from "@/lib/progress/types";
import { fetchJson } from "./fetch-json";
import { queryKeys } from "./keys";
import { useStudyQuery } from "./use-study-query";

export interface ReminderSettingsResponse {
  enabled: boolean;
  hour: number;
  devices: number;
  /** Push endpoints saved for this account. */
  endpoints: string[];
  timeZone: string;
  pushAvailable: boolean;
  publicKey: string | null;
}

/** A tab left open still rolls over to the new day (Cairo midnight) within this long. */
const PROGRESS_REFRESH_MS = 15 * 60_000;

/** Today's goal, streak, history and forecast. Refreshed after every review via STUDY_DATA_ROOTS. */
export function useProgressQuery() {
  return useStudyQuery({
    queryKey: queryKeys.progress(),
    // Only while the tab is visible (refetchIntervalInBackground defaults to false).
    refetchInterval: PROGRESS_REFRESH_MS,
    queryFn: ({ signal }) =>
      fetchJson<ProgressResponse>("/api/progress", {
        signal,
        fallbackMessage: "Could not load your progress.",
      }),
  });
}

export function useReminderSettingsQuery() {
  return useStudyQuery({
    queryKey: queryKeys.reminders(),
    queryFn: ({ signal }) =>
      fetchJson<ReminderSettingsResponse>("/api/reminders", {
        signal,
        fallbackMessage: "Could not load reminder settings.",
      }),
  });
}
