"use client";

import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function TrackLoading() {
  return (
    <div role="status" className="flex min-h-[260px] items-center justify-center gap-2 text-sm text-ink-muted">
      <Loader2 className="size-5 animate-spin text-primary" aria-hidden="true" />
      Loading lessons...
    </div>
  );
}

export function TrackError({ onRetry }: { onRetry: () => void }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-start gap-3 p-6">
        <p role="alert" className="text-sm font-medium text-danger">
          Could not load the lessons. Check your connection and try again.
        </p>
        <Button variant="outline" onClick={onRetry}>
          <RefreshCw className="size-4" aria-hidden="true" />
          Try again
        </Button>
      </CardContent>
    </Card>
  );
}
