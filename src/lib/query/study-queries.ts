"use client";

import { useQuery } from "@tanstack/react-query";
import type { WeaknessInsightDto } from "@/lib/ielts/types";
import type { DailyPlanSummary, UserProfileDto } from "@/lib/types/domain";
import { fetchJson } from "./fetch-json";
import { queryKeys } from "./keys";

export interface ExtendedDailyPlanSummary extends DailyPlanSummary {
  weaknessInsights?: WeaknessInsightDto[];
  benchmarkDue?: {
    isDue: boolean;
    daysSinceLast: number | null;
    lastTestDate: string | null;
  };
}

export async function fetchProfile(signal?: AbortSignal): Promise<UserProfileDto | null> {
  const raw = await fetchJson<UserProfileDto | { profile?: UserProfileDto } | null>(
    "/api/profile",
    { signal, fallbackMessage: "Could not load your profile." },
  );
  if (!raw) return null;
  const resolved = "profile" in raw && raw.profile ? raw.profile : (raw as UserProfileDto);
  return "userId" in resolved ? resolved : null;
}

export async function fetchDailyPlan(
  signal?: AbortSignal,
): Promise<ExtendedDailyPlanSummary | null> {
  const raw = await fetchJson<
    ExtendedDailyPlanSummary | { summary?: ExtendedDailyPlanSummary } | null
  >("/api/daily-plan", { signal, fallbackMessage: "Could not load today's study plan." });
  if (!raw) return null;
  const resolved =
    "summary" in raw && raw.summary ? raw.summary : (raw as ExtendedDailyPlanSummary);
  return "dueCardsCount" in resolved ? resolved : null;
}

export function useProfileQuery() {
  return useQuery({
    queryKey: queryKeys.profile(),
    queryFn: ({ signal }) => fetchProfile(signal),
  });
}

/** Shared by the app shell (nav badge) and the Today page: one request, one cache entry. */
export function useDailyPlanQuery() {
  return useQuery({
    queryKey: queryKeys.dailyPlan(),
    queryFn: ({ signal }) => fetchDailyPlan(signal),
  });
}
