"use client";

import { useStudioSession } from "@/components/layout/studio-session";
import type { CefrLevel } from "@/lib/types/domain";
import { knownLevel } from "@/lib/levels";
import { useCurriculum } from "@/lib/query/use-curriculum";
import { useUrlParam } from "@/lib/use-url-param";
import { cn } from "@/lib/utils";
import { TrackError, TrackLoading } from "./track-state";
import { UnitList } from "./unit-row";

const LEVELS: CefrLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];

export function CurriculumHub() {
  const { profile, isLoadingSession } = useStudioSession();
  const path = useCurriculum("general");
  // Until they tap a level: the learner's own, or the last one they studied.
  const [picked, setPicked] = useUrlParam("level");

  if (path.isPending || isLoadingSession) return <TrackLoading />;
  if (!path.data) return <TrackError onRetry={() => void path.refetch()} />;

  const units = path.data.units ?? [];
  const level =
    LEVELS.find((item) => item === picked) ??
    knownLevel(profile?.cefrBySkill) ??
    units.findLast((unit) => unit.status !== "not_started")?.cefrLevel ??
    "A1";
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Level" className="grid grid-cols-6 gap-1.5 sm:max-w-lg sm:gap-2">
        {LEVELS.map((item) => {
          const active = level === item;
          const lessons = units.filter((unit) => unit.cefrLevel === item);
          const done = lessons.filter((unit) => unit.status === "completed").length;
          return (
            <button
              key={item}
              type="button"
              onClick={() => setPicked(item)}
              aria-pressed={active}
              aria-label={`${item}, ${done} of ${lessons.length} lessons done`}
              className={cn(
                "flex min-h-13 cursor-pointer flex-col items-center justify-center rounded-xl border transition-colors",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-surface text-ink hover:border-border-strong",
              )}
            >
              <span className="text-sm font-bold">{item}</span>
              <span className={cn("font-mono text-xs", !active && "text-ink-muted")}>
                {done}/{lessons.length}
              </span>
            </button>
          );
        })}
      </div>
      <UnitList units={units.filter((unit) => unit.cefrLevel === level)} />
    </div>
  );
}
