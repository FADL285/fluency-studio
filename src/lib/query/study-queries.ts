"use client";

import { useQuery } from "@tanstack/react-query";
import type { DailyPlanResponse } from "@/lib/daily-plan/summary";
import type { UserProfileDto } from "@/lib/types/domain";
import { errorMessage, fetchJson } from "./fetch-json";
import { queryKeys } from "./keys";

export type ExtendedDailyPlanSummary = DailyPlanResponse;

export interface MeResponse {
  profile: UserProfileDto | null;
  dailyPlan: ExtendedDailyPlanSummary | null;
  /** Set when the plan failed on the server while the profile loaded. */
  dailyPlanError?: string;
}

const PLAN_FALLBACK = "Could not load today's study plan.";

export async function fetchMe(signal?: AbortSignal): Promise<MeResponse> {
  const raw = await fetchJson<Partial<MeResponse> | null>("/api/me", {
    signal,
    fallbackMessage: PLAN_FALLBACK,
  });
  return {
    profile: raw?.profile ?? null,
    dailyPlan: raw?.dailyPlan ?? null,
    ...(raw?.dailyPlanError ? { dailyPlanError: raw.dailyPlanError } : {}),
  };
}

/** Profile and daily plan come from one cached /api/me request shared by the shell and pages. */
export function useMeQuery() {
  return useQuery({
    queryKey: queryKeys.me(),
    queryFn: ({ signal }) => fetchMe(signal),
  });
}

/** The daily plan with its own error, so a failed plan never blanks the profile or vice versa. */
export function useDailyPlan() {
  const query = useMeQuery();
  const summary = query.data?.dailyPlan ?? null;
  const error = summary
    ? null
    : query.data?.dailyPlanError ??
      (query.isError ? errorMessage(query.error, PLAN_FALLBACK) : null);
  return {
    summary,
    loading: query.isPending,
    error,
    isFetching: query.isFetching,
    refetch: () => query.refetch(),
  };
}
