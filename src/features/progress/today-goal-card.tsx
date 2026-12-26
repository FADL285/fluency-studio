"use client";

import Link from "next/link";
import { ArrowRight, Flame } from "lucide-react";
import { Card } from "@/components/ui/card";
import { useProgressQuery } from "@/lib/query/progress-queries";
import { GoalRing } from "./goal-ring";
import { displayMinutes } from "./format";

/** Today's study minutes against the daily goal, with the streak. Opens the progress page. */
export function TodayGoalCard({ fallbackGoal }: { fallbackGoal: number }) {
  const { data, isPending, isError } = useProgressQuery();
  const goal = data?.today.goalMinutes ?? fallbackGoal;
  const minutes = data?.today.minutes ?? 0;
  const reviews = data?.today.reviews ?? 0;
  const streak = data?.streak ?? 0;
  const done = minutes >= goal;

  return (
    <Card className="col-span-2">
      <Link
        href="/progress"
        className="group flex items-center gap-4 rounded-2xl p-4 transition-colors hover:bg-surface-muted/50"
      >
        {isPending ? (
          <div className="size-[72px] shrink-0 rounded-full bg-surface-muted motion-safe:animate-pulse" />
        ) : (
          <GoalRing value={minutes} goal={goal} label={`${displayMinutes(minutes)} of ${goal} minutes today`}>
            <span className="font-display text-lg font-semibold leading-none text-ink">
              {displayMinutes(minutes)}
            </span>
            <span className="text-[0.65rem] leading-tight text-ink-muted">/ {goal} min</span>
          </GoalRing>
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-xs font-medium text-ink-muted">Today&apos;s goal</span>
          {isPending ? (
            <span className="h-5 w-40 rounded bg-surface-muted motion-safe:animate-pulse" />
          ) : isError && !data ? (
            <span className="text-sm text-ink-muted">Couldn&apos;t load today&apos;s minutes.</span>
          ) : (
            <span className="text-sm font-semibold text-ink">
              {done
                ? "Goal done for today"
                : reviews > 0
                  ? `${reviews} ${reviews === 1 ? "review" : "reviews"} so far`
                  : minutes > 0
                    ? "Speaking practice counted"
                    : "Not started yet"}
            </span>
          )}
          <span className="flex items-center gap-1.5 text-xs text-ink-muted">
            <Flame
              className={streak > 0 ? "size-3.5 text-accent-ink" : "size-3.5"}
              aria-hidden="true"
            />
            {streak} {streak === 1 ? "day" : "days"} streak
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-primary">
          <span className="hidden sm:inline">Progress</span>
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      </Link>
    </Card>
  );
}
