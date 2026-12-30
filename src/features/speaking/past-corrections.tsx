"use client";

import * as React from "react";
import { Disclosure } from "@/components/ui/disclosure";
import { Button } from "@/components/ui/button";
import { CorrectionCard, useSavedSentences } from "@/features/speaking/correction-card";
import type { SpeakingCorrectionDto, SpeakingSessionDto } from "@/lib/speaking/types";

const FIRST_SHOWN = 5;

/** Corrections from earlier conversations, here or with an assistant. Folded away until asked for. */
export function PastCorrections() {
  const [corrections, setCorrections] = React.useState<SpeakingCorrectionDto[]>([]);
  const [sessions, setSessions] = React.useState<SpeakingSessionDto[]>([]);
  const [showAll, setShowAll] = React.useState(false);

  const { isSaved, markSaved } = useSavedSentences(corrections);

  React.useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/speaking/session", { signal: controller.signal });
        if (!response.ok) return;
        const body = (await response.json()) as {
          sessions?: SpeakingSessionDto[];
          corrections?: SpeakingCorrectionDto[];
        };
        setSessions(body.sessions ?? []);
        setCorrections(body.corrections ?? []);
      } catch {
        // An extra: a new conversation works without the old ones.
      }
    })();
    return () => controller.abort();
  }, []);

  if (corrections.length === 0) return null;
  const shown = showAll ? corrections : corrections.slice(0, FIRST_SHOWN);

  return (
    <Disclosure title={`Past corrections (${corrections.length})`}>
      <ul className="grid gap-3 lg:grid-cols-2">
        {shown.map((correction) => {
          const session = sessions.find((item) => item.id === correction.sessionId);
          return (
            <CorrectionCard
              key={correction.id}
              correction={correction}
              accent={session?.accent ?? "US"}
              cefrLevel={session?.cefrEstimate ?? "B2"}
              saved={isSaved(correction)}
              onSaved={() => markSaved(correction)}
            />
          );
        })}
      </ul>
      {shown.length < corrections.length ? (
        <Button variant="ghost" className="mt-3 w-full" onClick={() => setShowAll(true)}>
          Show all
        </Button>
      ) : null}
    </Disclosure>
  );
}
