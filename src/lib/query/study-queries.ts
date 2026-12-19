"use client";

import { useQuery } from "@tanstack/react-query";
import type { DailyPlanResponse } from "@/lib/daily-plan/summary";
import type { UserProfileDto } from "@/lib/types/domain";
import { fetchJson } from "./fetch-json";
import { queryKeys } from "./keys";

export type ExtendedDailyPlanSummary = DailyPlanResponse;

export interface MeResponse {
  profile: UserProfileDto | null;
  dailyPlan: ExtendedDailyPlanSummary | null;
}

export async function fetchMe(signal?: AbortSignal): Promise<MeResponse> {
  const raw = await fetchJson<Partial<MeResponse> | null>("/api/me", {
    signal,
    fallbackMessage: "Could not load today's study plan.",
  });
  return { profile: raw?.profile ?? null, dailyPlan: raw?.dailyPlan ?? null };
}

const meQuery = {
  queryKey: queryKeys.me(),
  queryFn: ({ signal }: { signal: AbortSignal }) => fetchMe(signal),
};

/** Profile and daily plan come from one cached /api/me request shared by the shell and pages. */
export function useProfileQuery() {
  return useQuery({ ...meQuery, select: (data: MeResponse) => data.profile });
}

export function useDailyPlanQuery() {
  return useQuery({ ...meQuery, select: (data: MeResponse) => data.dailyPlan });
}
