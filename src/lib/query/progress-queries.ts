"use client";

import { useQuery } from "@tanstack/react-query";
import type { ProgressResponse } from "@/lib/progress/types";
import { fetchJson } from "./fetch-json";
import { queryKeys } from "./keys";

export interface ReminderSettingsResponse {
  enabled: boolean;
  hour: number;
  devices: number;
  timeZone: string;
  pushAvailable: boolean;
  publicKey: string | null;
}

/** Today's goal, streak, history and forecast. Refreshed after every review via STUDY_DATA_ROOTS. */
export function useProgressQuery() {
  return useQuery({
    queryKey: queryKeys.progress(),
    queryFn: ({ signal }) =>
      fetchJson<ProgressResponse>("/api/progress", {
        signal,
        fallbackMessage: "Could not load your progress.",
      }),
  });
}

export function useReminderSettingsQuery() {
  return useQuery({
    queryKey: queryKeys.reminders(),
    queryFn: ({ signal }) =>
      fetchJson<ReminderSettingsResponse>("/api/reminders", {
        signal,
        fallbackMessage: "Could not load reminder settings.",
      }),
  });
}
