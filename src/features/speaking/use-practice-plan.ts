import { fetchJson } from "@/lib/query/fetch-json";
import { queryKeys } from "@/lib/query/keys";
import { useStudyQuery } from "@/lib/query/use-study-query";
import type { PracticePlan } from "@/lib/speaking/practice-plan";

/**
 * What the coach will practice next. Finishing a conversation refreshes it. Give the id of a
 * finished conversation that the learner carries on.
 */
export function usePracticePlan(conversationId?: string): PracticePlan | null {
  const { data } = useStudyQuery({
    queryKey: queryKeys.speakingPlan(conversationId),
    queryFn: ({ signal }) =>
      fetchJson<{ plan: PracticePlan | null }>(`/api/speaking/plan${conversationId ? `?conversationId=${conversationId}` : ""}`, {
        signal,
        fallbackMessage: "Could not load today's speaking plan.",
      }),
  });
  return data?.plan ?? null;
}
