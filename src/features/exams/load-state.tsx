import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HttpError } from "@/lib/query/fetch-json";

/** True once the server says the exam is gone, even while a copy of it is still cached. */
export const isExamGone = (error: Error | null) => error instanceof HttpError && error.status === 404;

/** What a page about exams shows while it has none: loading, gone, or a way to try again. */
export function ExamLoadState({ error, onRetry }: { error: Error | null; onRetry: () => void }) {
  if (!error) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading">
        <div className="h-24 rounded-2xl bg-surface-muted motion-safe:animate-pulse" />
        <div className="h-24 rounded-2xl bg-surface-muted motion-safe:animate-pulse" />
      </div>
    );
  }
  const isGone = isExamGone(error);
  return (
    <Card className="flex flex-col items-center gap-3 p-6 text-center">
      <p className="text-sm text-ink-muted">{isGone ? "This exam doesn't exist anymore." : error.message}</p>
      {isGone ? null : (
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      )}
    </Card>
  );
}
