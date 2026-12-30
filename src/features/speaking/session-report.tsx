"use client";

import * as React from "react";
import { MessageCircle, Waves } from "lucide-react";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Button } from "@/components/ui/button";
import { CorrectionCard, useSavedSentences } from "@/features/speaking/correction-card";
import { usePracticePlan } from "@/features/speaking/use-practice-plan";
import type { FinalizedSessionPayload } from "@/features/speaking/voice-coach";
import type { AccentPreference } from "@/lib/types/domain";

interface SessionReportProps {
  report: FinalizedSessionPayload;
  accent: AccentPreference;
  onKeepTalking: () => void;
  onNewConversation: () => void;
  onPracticeSounds: () => void;
}

/** What the learner gets at the end of a conversation, in place of the conversation. */
export function SessionReport({
  report,
  accent,
  onKeepTalking,
  onNewConversation,
  onPracticeSounds,
}: SessionReportProps) {
  const { session, corrections, detectedWeakSounds } = report;
  const { isSaved, markSaved } = useSavedSentences(corrections);
  const hasSecondRound = Boolean(usePracticePlan()?.secondRound);
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  // The button that was pressed is gone, so a screen reader continues from the result.
  React.useEffect(() => headingRef.current?.focus({ preventScroll: true }), []);

  return (
    <section aria-labelledby="session-report-heading" className="space-y-4">
      <div className="space-y-2">
        <h2
          id="session-report-heading"
          ref={headingRef}
          tabIndex={-1}
          className="font-display text-xl font-bold text-ink focus-visible:outline-none"
        >
          {corrections.length === 0
            ? "No corrections this time"
            : `${corrections.length} ${corrections.length === 1 ? "sentence" : "sentences"} to say better`}
        </h2>
        <ArText as="p" className="text-sm text-ink">
          {session.feedbackAr}
        </ArText>
        <p className="text-xs text-ink-muted">
          Estimated level {session.cefrEstimate}, IELTS {session.estimatedBand.toFixed(1)}
        </p>
      </div>

      {corrections.length > 0 ? (
        <ul className="grid gap-3 lg:grid-cols-2">
          {corrections.map((correction) => (
            <CorrectionCard
              key={correction.id}
              correction={correction}
              accent={accent}
              cefrLevel={session.cefrEstimate}
              saved={isSaved(correction)}
              onSaved={() => markSaved(correction)}
            />
          ))}
        </ul>
      ) : null}

      {detectedWeakSounds.length > 0 ? (
        <button
          type="button"
          onClick={onPracticeSounds}
          className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-2.5 text-left transition-colors hover:bg-surface-muted"
        >
          <Waves className="size-5 shrink-0 text-primary" aria-hidden="true" />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-ink">Practice your sounds</span>
            <EnText className="block truncate text-xs text-ink-muted">
              {detectedWeakSounds.map((sound) => `${sound.phonemeOrPattern} (${sound.exampleWord})`).join(", ")}
            </EnText>
          </span>
        </button>
      ) : null}

      {hasSecondRound ? (
        <ArText as="p" className="text-sm text-ink">
          قول نفس الكلام مرة تانية بالجمل الصح. المرة التانية هي اللي بتثبّت التصحيح.
        </ArText>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button size="lg" onClick={onNewConversation}>
          <MessageCircle className="size-4" aria-hidden="true" />
          {hasSecondRound ? "Say it again, better" : "New conversation"}
        </Button>
        <Button size="lg" variant="ghost" onClick={onKeepTalking}>
          Keep talking
        </Button>
      </div>
    </section>
  );
}
