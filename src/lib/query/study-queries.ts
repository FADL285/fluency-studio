"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { DailyPlanResponse } from "@/lib/daily-plan/summary";
import type { UserProfileDto } from "@/lib/types/domain";
import { rememberDeviceTimeZone } from "@/lib/fsrs/daily-limit";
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
  // Today's due count depends on when the learner's day starts.
  rememberDeviceTimeZone();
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

/**
 * When only the plan failed on the server, keep the last good plan instead of replacing it
 * with null. The error stays on the result, so a screen with no plan still shows it.
 */
export function keepLastGoodPlan(previous: MeResponse | undefined, next: MeResponse): MeResponse {
  if (next.dailyPlan || !next.dailyPlanError || !previous?.dailyPlan) return next;
  // Only ever reuse a plan that belongs to the same account.
  if (!next.profile?.userId || previous.profile?.userId !== next.profile.userId) return next;
  return { ...next, dailyPlan: previous.dailyPlan };
}

/** Profile and daily plan come from one cached /api/me request shared by the shell and pages. */
export function useMeQuery() {
  const client = useQueryClient();
  return useQuery({
    queryKey: queryKeys.me(),
    queryFn: async ({ signal }) =>
      keepLastGoodPlan(client.getQueryData<MeResponse>(queryKeys.me()), await fetchMe(signal)),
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
