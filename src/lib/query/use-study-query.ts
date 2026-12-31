"use client";

import { useQuery, type QueryKey, type UseQueryOptions, type UseQueryResult } from "@tanstack/react-query";
import { useHydrated } from "@/lib/use-hydrated";

/** `useQuery` for the learner's data. Data saved on the device shows only after hydration. */
export function useStudyQuery<Data, Key extends QueryKey>(
  options: UseQueryOptions<Data, Error, Data, Key>,
): UseQueryResult<Data> {
  const hydrated = useHydrated();
  const result = useQuery(options);
  if (hydrated) return result;
  return {
    status: "pending",
    fetchStatus: "fetching",
    data: undefined,
    error: null,
    isPending: true,
    isLoading: true,
    isFetching: true,
    isSuccess: false,
    isError: false,
    isPlaceholderData: false,
    refetch: result.refetch,
  } as UseQueryResult<Data>;
}
