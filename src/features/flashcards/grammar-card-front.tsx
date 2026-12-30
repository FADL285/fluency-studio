"use client";

import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { gapForRule } from "@/lib/grammar/sentence-gap";
import type { GrammarNoteDto } from "@/lib/types/domain";

/** The rule's examples, starting with the one this review asks about. Each review moves on by one. */
export function examplesFrom(note: GrammarNoteDto, turn: number): GrammarNoteDto["examples"] {
  const start = note.examples.length > 0 ? turn % note.examples.length : 0;
  return [...note.examples.slice(start), ...note.examples.slice(0, start)];
}

/**
 * Front face of a grammar card: a sentence to work with, not only the rule's name. Each review
 * (`turn`) shows another example, so the learner practices the rule and not one sentence.
 */
export function GrammarCardFront({ note, turn }: { note: GrammarNoteDto; turn: number }) {
  const sentence = examplesFrom(note, turn)[0]?.sentenceEn ?? null;
  const gap = sentence ? gapForRule(note.title, sentence) : null;

  return (
    <div className="my-auto flex flex-col items-center gap-4 py-4 text-center">
      <EnText as="div" className="font-display text-xl font-bold text-ink sm:text-2xl text-center">
        {note.title}
      </EnText>
      {sentence ? (
        <div className="w-full max-w-xl rounded-2xl border border-border bg-surface-muted/60 px-4 py-4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            {gap ? "Complete the sentence" : "Example"}
          </p>
          <EnText as="div" className="text-lg leading-relaxed text-ink text-center">
            {/* A word looked up here is saved with its sentence, so a blank must not be in it. */}
            {gap ? (
              gap.prompt
            ) : (
              <InteractiveText text={sentence} sourceType="fsrs_grammar" className="text-lg leading-relaxed" />
            )}
          </EnText>
          {gap ? (
            <EnText as="p" className="mt-3 text-sm font-semibold text-primary text-center">
              {gap.choices.join(" / ")}
            </EnText>
          ) : (
            <div data-no-flip="true" className="mt-2 flex justify-center">
              <AudioButton text={sentence} accent="US" label="" ariaLabel="Play the example" size="sm" variant="ghost" />
            </div>
          )}
        </div>
      ) : null}
      <ArText as="p" className="text-sm text-ink-muted text-center">
        {gap
          ? "كمّل الجملة، وقول اخترت الكلمة دي ليه."
          : sentence
            ? "اشرح القاعدة بكلامك، وقول جملة من عندك زي دي."
            : "اشرح القاعدة بكلامك، وقول جملة من عندك."}
      </ArText>
    </div>
  );
}
