"use client";

import { queryOptions, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { DailyPlanResponse } from "@/lib/daily-plan/summary";
import type { UserProfileDto } from "@/lib/types/domain";
import { rememberDeviceTimeZone } from "@/lib/fsrs/daily-limit";
import { markerGeneration } from "@/lib/offline/page-cache";
import { errorMessage, fetchJson } from "./fetch-json";
import { queryKeys } from "./keys";
import { useStudyQuery } from "./use-study-query";

type ExtendedDailyPlanSummary = DailyPlanResponse;

export interface MeResponse {
  profile: UserProfileDto | null;
  dailyPlan: ExtendedDailyPlanSummary | null;
  /** Set when the plan failed on the server while the profile loaded. */
  dailyPlanError?: string;
  /** Which client asked for it (see `isAnsweredHere`): a copy restored from the device keeps the old one. */
  askedBy?: string;
  /** The offline account marker when it was asked for (see `setOfflineAccount`). */
  askedUnder?: string | null;
}

const clientIds = new WeakMap<QueryClient, string>();

function clientId(client: QueryClient): string {
  let id = clientIds.get(client);
  if (!id) {
    id = `${Date.now()}-${Math.random()}`;
    clientIds.set(client, id);
  }
  return id;
}

/**
 * Whether the server gave `client` this answer. A copy restored from the device can look just
 * fetched to React Query, but says nothing about who is signed in now.
 */
export function isAnsweredHere(client: QueryClient, me: MeResponse | undefined): boolean {
  return me?.askedBy === clientId(client);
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

export function meQueryOptions(client: QueryClient) {
  return queryOptions({
    queryKey: queryKeys.me(),
    queryFn: async ({ signal }): Promise<MeResponse> => {
      const askedUnder = await markerGeneration();
      const me = await fetchMe(signal);
      return {
        ...keepLastGoodPlan(client.getQueryData<MeResponse>(queryKeys.me()), me),
        askedBy: clientId(client),
        askedUnder,
      };
    },
    // Off by default with networkMode "always", but a start without a connection leaves the
    // account unconfirmed until the server answers.
    refetchOnReconnect: "always",
    // A restored copy is shown at once, but the account is confirmed only by a new answer.
    refetchOnMount: (query) => (isAnsweredHere(client, query.state.data) ? true : "always"),
  });
}

/** Profile and daily plan come from one cached /api/me request shared by the shell and pages. */
export function useMeQuery() {
  return useStudyQuery(meQueryOptions(useQueryClient()));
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
