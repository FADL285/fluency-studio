import type { CourseProgressCounts } from "@/lib/courses/types";
import { Progress } from "@/components/ui/progress";
import { pluralize } from "@/features/courses/api";

/** "12 words · 3 grammar rules · 4 to review" with a learned-so-far bar. */
export function CourseProgressLine({
  counts,
  label,
}: {
  counts: CourseProgressCounts;
  label: string;
}) {
  const total = counts.wordCount + counts.grammarCount;
  return (
    <div className="space-y-2">
      <p className="text-sm text-ink-muted">
        {pluralize(counts.wordCount, "word")} ·{" "}
        {pluralize(counts.grammarCount, "grammar rule")}
        {counts.dueCount > 0 ? (
          <span className="font-semibold text-primary">
            {" "}
            · {counts.dueCount} to review
          </span>
        ) : null}
      </p>
      {total > 0 ? (
        <div className="space-y-1">
          <Progress value={counts.learnedCount} max={total} label={label} />
          <p className="text-xs text-ink-muted">
            {counts.learnedCount} of {total} remembered well
          </p>
        </div>
      ) : null}
    </div>
  );
}
