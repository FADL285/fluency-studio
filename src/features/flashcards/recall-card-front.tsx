"use client";

import * as React from "react";
import { Ear, Languages, Lightbulb } from "lucide-react";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Button } from "@/components/ui/button";
import type { VocabItemDto } from "@/lib/types/domain";
import type { VocabSiblingType } from "@/lib/fsrs/siblings";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Replaces the term (and simple inflections such as "-s", "-ed", "-ing") with a blank.
 * Returns null when the term isn't in the sentence, so a hint never leaks the answer.
 */
export function maskTermInSentence(sentence: string, term: string): string | null {
  const trimmed = term.trim();
  if (!trimmed) return null;
  // Only add suffixes that fit the term's spelling, so "car" never matches "card"
  // and "hat" never matches "hates", while "reconcile" still matches "reconciled".
  const lower = trimmed.toLowerCase();
  const escaped = escapeRegExp(trimmed);
  const forms = [`${escaped}s?`];
  if (/(s|x|z|ch|sh)$/.test(lower)) forms.push(`${escaped}es`);
  if (lower.length >= 4 || /^[^aeiou]*[aeiou][^aeiouwxy]$/.test(lower)) {
    if (lower.endsWith("e")) {
      forms.push(`${escaped}d`, `${escapeRegExp(trimmed.slice(0, -1))}ing`);
    } else if (/[^aeiou]y$/.test(lower)) {
      const stem = escapeRegExp(trimmed.slice(0, -1));
      forms.push(`${stem}ies`, `${stem}ied`, `${escaped}ing`);
    } else if (/^[^aeiou]*[aeiou][^aeiouwxy]$/.test(lower)) {
      // One-syllable consonant-vowel-consonant words double the last letter:
      // "star" -> "starred"/"starring", so "stared" (from "stare") is never blanked.
      const doubled = `${escaped}${escapeRegExp(trimmed.slice(-1))}`;
      forms.push(`${doubled}ed`, `${doubled}ing`);
    } else {
      forms.push(`${escaped}ed`, `${escaped}ing`);
    }
  }
  const pattern = new RegExp(`\\b(?:${forms.join("|")})\\b`, "gi");
  if (!pattern.test(sentence)) return null;
  return sentence.replace(pattern, "_____");
}

/** "s _ _ _ _ (5 letters)" style hint: first letter, then one blank per letter. */
export function letterHint(term: string): string {
  const words = term.trim().split(/\s+/);
  return words
    .map((word) =>
      Array.from(word)
        .map((ch, idx) => (idx === 0 ? ch : /[\p{L}\p{N}]/u.test(ch) ? "_" : ch))
        .join(" "),
    )
    .join("   ");
}

export interface RecallCardFrontProps {
  kind: VocabSiblingType;
  vocab: VocabItemDto;
}

/**
 * Front face of a recall card. Shows the prompt only: the English word stays hidden
 * until the learner flips the card.
 */
export function RecallCardFront({ kind, vocab }: RecallCardFrontProps) {
  const [showHint, setShowHint] = React.useState(false);

  if (kind === "vocab_listen") {
    return (
      <div className="my-auto flex flex-col items-center gap-5 py-4 text-center">
        <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
          <Ear className="size-7" aria-hidden="true" />
        </span>
        <div className="space-y-1.5">
          <p className="font-display text-2xl font-bold text-ink">What did you hear?</p>
          <ArText as="p" className="text-sm text-ink-muted text-center">
            اسمع الكلمة، وقول هي إيه ومعناها قبل ما تقلب الكارت.
          </ArText>
        </div>
        <div data-no-flip="true" className="flex flex-wrap items-center justify-center gap-2">
          <AudioButton
            text={vocab.term}
            accent="US"
            label="Play"
            ariaLabel="Play the hidden word, US accent"
          />
          <AudioButton
            text={vocab.term}
            accent="UK"
            label="UK"
            variant="outline"
            ariaLabel="Play the hidden word, UK accent"
          />
        </div>
      </div>
    );
  }

  const partOfSpeech = vocab.allMeanings[0]?.partOfSpeech;
  const maskedContext = vocab.sourceContexts
    .map((ctx) => maskTermInSentence(ctx.sentence, vocab.term))
    .find((masked): masked is string => Boolean(masked));

  return (
    <div className="my-auto flex flex-col items-center gap-4 py-4 text-center">
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
        <Languages className="size-3.5" aria-hidden="true" />
        Say it in English
      </span>
      <ArText
        as="p"
        className="font-display text-3xl font-bold text-ink sm:text-4xl text-center"
      >
        {vocab.primaryMeaningAr}
      </ArText>
      {partOfSpeech ? (
        <EnText className="font-mono text-xs text-ink-muted">{partOfSpeech}</EnText>
      ) : null}

      {maskedContext ? (
        <div className="mt-1 max-w-xl rounded-2xl border border-border bg-surface-muted/60 px-4 py-3">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Fill the blank
          </p>
          <EnText as="div" className="text-sm leading-relaxed text-ink text-center">
            <InteractiveText
              text={maskedContext}
              sourceType="fsrs_recall_context"
              className="text-sm leading-relaxed"
            />
          </EnText>
        </div>
      ) : null}

      <div data-no-flip="true" className="min-h-11">
        {showHint ? (
          <EnText
            as="p"
            className="font-mono text-lg tracking-wide text-primary"
            aria-label={`Starts with ${vocab.term.trim()[0] ?? ""}`}
          >
            {letterHint(vocab.term)}
          </EnText>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setShowHint(true)}
            className="min-h-11 gap-1.5 text-ink-muted"
          >
            <Lightbulb className="size-3.5" aria-hidden="true" />
            Hint
          </Button>
        )}
      </div>
    </div>
  );
}

export const RECALL_KIND_LABEL: Record<VocabSiblingType, string> = {
  vocab_reverse: "Arabic → English",
  vocab_listen: "Listening",
};

export const RECALL_FLIP_LABEL: Record<VocabSiblingType, string> = {
  vocab_reverse: "Show the English word (Space)",
  vocab_listen: "Show the word (Space)",
};
