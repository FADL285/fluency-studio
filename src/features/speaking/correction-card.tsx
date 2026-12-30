"use client";

import * as React from "react";
import { BookmarkCheck, BookmarkPlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Button } from "@/components/ui/button";
import type { SpeakingCorrectionDto } from "@/lib/speaking/types";
import type { AccentPreference, CaptureResponse, CefrLevel } from "@/lib/types/domain";

/** Which better sentences were added from a list, so two mistakes with the same one add it once. */
export function useSavedSentences(corrections: SpeakingCorrectionDto[]) {
  const [added, setAdded] = React.useState<string[]>([]);
  return {
    isSaved: ({ correctedSentence }: SpeakingCorrectionDto) =>
      added.includes(correctedSentence) ||
      corrections.some((other) => other.savedToFsrs && other.correctedSentence === correctedSentence),
    markSaved: ({ correctedSentence }: SpeakingCorrectionDto) => setAdded((current) => [...current, correctedSentence]),
  };
}

interface CorrectionCardProps {
  correction: SpeakingCorrectionDto;
  accent: AccentPreference;
  cefrLevel: CefrLevel;
  saved: boolean;
  onSaved: () => void;
}

/** What the learner said, the better way to say it and why, with one button that keeps it for review. */
export function CorrectionCard({ correction, accent, cefrLevel, saved, onSaved }: CorrectionCardProps) {
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const response = await fetch("/api/vocab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          term: correction.correctedSentence,
          type: "correction",
          register: "work_safe",
          region: accent,
          primaryMeaningAr: correction.explanationAr,
          nuanceAr: `بدل الجملة دي: "${correction.userSentence}"`,
          examples: [
            {
              sentenceEn: correction.correctedSentence,
              meaningAr: correction.explanationAr,
              contextTag: "everyday",
            },
          ],
          cefrLevel,
          tags: ["speaking", "correction", correction.errorType],
          sourceType: "speaking",
          contextSentence: `What you said: "${correction.userSentence}" → Native speaker: "${correction.correctedSentence}"`,
        }),
      });
      const body = (await response.json().catch(() => null)) as CaptureResponse | { error?: string } | null;
      if (!response.ok || !body || !("item" in body)) {
        toast.error((body && "error" in body && body.error) || "Could not add this sentence to your review.");
        return;
      }
      onSaved();
      window.dispatchEvent(new CustomEvent("fluency:vocab-updated"));
    } catch {
      toast.error("No connection. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <li className="space-y-3 rounded-2xl border border-border bg-surface p-4">
      <div className="space-y-1">
        <span className="text-xs font-medium text-ink-muted">You said</span>
        <EnText as="p" className="text-sm text-ink-muted">
          {correction.userSentence}
        </EnText>
      </div>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <span className="text-xs font-medium text-primary">Better</span>
          <InteractiveText
            text={correction.correctedSentence}
            sourceType="speaking"
            className="text-base font-semibold leading-relaxed text-ink [&_p]:m-0"
          />
        </div>
        <AudioButton
          text={correction.correctedSentence}
          accent={accent}
          size="sm"
          label=""
          ariaLabel="Listen to the better sentence"
          className="shrink-0"
        />
      </div>
      <ArText as="p" className="text-sm text-ink-muted">
        {correction.explanationAr}
      </ArText>
      <Button variant={saved ? "ghost" : "soft"} className="w-full" disabled={saving || saved} onClick={() => void save()}>
        {saving ? (
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : saved ? (
          <BookmarkCheck className="size-4 text-success" aria-hidden="true" />
        ) : (
          <BookmarkPlus className="size-4" aria-hidden="true" />
        )}
        {saving ? "Adding…" : saved ? "In your review" : "Add to review"}
      </Button>
    </li>
  );
}
