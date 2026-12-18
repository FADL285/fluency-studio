import type { DailyPlanSummary } from "@/lib/types/domain";

export type NextStep =
  | { kind: "loading" }
  | { kind: "empty-deck" }
  | { kind: "review"; due: number; minutes: number }
  | { kind: "caught-up" }
  | { kind: "unknown" };

/** Average seconds to flip and rate one card. */
const SECONDS_PER_CARD = 8;

/**
 * Picks the single most useful action for the Today page:
 * review due cards first, then help an empty deck get its first words,
 * otherwise send the learner to speaking practice.
 */
export function resolveNextStep(
  loading: boolean,
  summary: Pick<DailyPlanSummary, "dueCardsCount" | "totalCardsCount"> | null,
): NextStep {
  if (!summary) return loading ? { kind: "loading" } : { kind: "unknown" };
  const due = summary.dueCardsCount;
  if (due > 0) {
    return {
      kind: "review",
      due,
      minutes: Math.max(1, Math.ceil((due * SECONDS_PER_CARD) / 60)),
    };
  }
  if (summary.totalCardsCount === 0) return { kind: "empty-deck" };
  return { kind: "caught-up" };
}
