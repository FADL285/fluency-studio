"use client";

import * as React from "react";
import { Sparkles } from "lucide-react";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { PendingExplanation } from "@/components/layout/pending-explanation";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { containsArabic } from "@/lib/courses/parse";
import type { FsrsDueCardView, GrammarNoteDto, VocabItemDto } from "@/lib/types/domain";

const MAX_WORD_EXAMPLES = 2;
const MAX_RULE_EXAMPLES = 3;

interface Example {
  sentenceEn: string;
  meaningAr?: string;
}

/** The sentence the word was met in first, then the ones written for it. */
function wordExamples(vocab: VocabItemDto): Example[] {
  const met = vocab.sourceContexts.map(({ sentence }) => ({ sentenceEn: sentence }));
  const all: Example[] = [...vocab.examples, ...met].filter(({ sentenceEn }) => sentenceEn.trim());
  const own = met[0] && all.find(({ sentenceEn }) => sentenceEn === met[0].sentenceEn);
  const ordered = own ? [own, ...all] : all;
  // The first copy of a sentence stays: the written examples come first, and they have the translation.
  return ordered
    .filter(({ sentenceEn }, index) => ordered.findIndex((other) => other.sentenceEn === sentenceEn) === index)
    .slice(0, MAX_WORD_EXAMPLES);
}

/** A new word or rule, taught before the first question about it. */
export function NewCardLesson({ view, ref }: { view: FsrsDueCardView; ref?: React.Ref<HTMLDivElement> }) {
  const label = view.grammar ? "New rule" : view.vocab?.type === "correction" ? "New correction" : "New word";
  return (
    <Card
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-label={label}
      className="min-h-[24rem] w-full scroll-mt-24 border-primary/30 bg-surface p-5 sm:p-7"
    >
      <div className="flex flex-col gap-5">
        <Badge variant="accent" className="w-fit gap-1">
          <Sparkles className="size-3" aria-hidden="true" />
          {label}
        </Badge>
        {view.vocab ? <WordLesson vocab={view.vocab} /> : null}
        {view.grammar ? <RuleLesson note={view.grammar} /> : null}
        <ArText as="p" className="text-sm text-ink-muted">
          {view.grammar
            ? "اقرا القاعدة والأمثلة بصوت عالي. هنسألك فيها بعد كام كارت."
            : "اسمعها وقولها بصوت عالي مرتين. هنسألك فيها بعد كام كارت."}
        </ArText>
      </div>
    </Card>
  );
}

function WordLesson({ vocab }: { vocab: VocabItemDto }) {
  return (
    <>
      <div className="flex flex-col gap-3">
        <h2 className="font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
          <EnText className="font-display">{vocab.term}</EnText>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <AudioButton text={vocab.term} accent="US" label="US" size="sm" />
          <AudioButton text={vocab.term} accent="UK" label="UK" size="sm" variant="outline" />
          {vocab.ipa ? <EnText className="font-mono text-sm text-ink-muted">{vocab.ipa}</EnText> : null}
        </div>
      </div>
      <div className="rounded-2xl border border-primary/25 bg-primary-soft/55 p-4">
        {vocab.primaryMeaningAr ? (
          <ArText as="p" className="text-xl font-bold text-ink sm:text-2xl">
            {vocab.primaryMeaningAr}
          </ArText>
        ) : (
          <PendingExplanation />
        )}
        {vocab.nuanceAr ? (
          <ArText as="p" className="mt-2 text-sm text-ink-muted">
            {vocab.nuanceAr}
          </ArText>
        ) : null}
      </div>
      <Examples examples={wordExamples(vocab)} sourceType="fsrs_example" />
      {vocab.mnemonicAr ? (
        <ArText as="p" className="rounded-2xl border border-accent/30 bg-accent-soft/65 p-4 text-sm text-ink">
          {vocab.mnemonicAr}
        </ArText>
      ) : null}
    </>
  );
}

function RuleLesson({ note }: { note: GrammarNoteDto }) {
  const Explanation = containsArabic(note.explanationAr) ? ArText : EnText;
  return (
    <>
      <h2 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
        <EnText className="font-display">{note.title}</EnText>
      </h2>
      <div className="rounded-2xl border border-primary/25 bg-primary-soft/55 p-4">
        <Explanation as="p" className="whitespace-pre-line text-base text-ink">
          {note.explanationAr}
        </Explanation>
      </div>
      <Examples examples={note.examples.slice(0, MAX_RULE_EXAMPLES)} sourceType="fsrs_grammar" />
    </>
  );
}

function Examples({ examples, sourceType }: { examples: Example[]; sourceType: string }) {
  if (examples.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2.5">
      {examples.map(({ sentenceEn, meaningAr }) => (
        <li key={sentenceEn} className="rounded-xl border border-border bg-surface-muted/40 p-3.5">
          <div className="flex items-start justify-between gap-2">
            <InteractiveText text={sentenceEn} sourceType={sourceType} className="text-base leading-relaxed" />
            <AudioButton
              text={sentenceEn}
              accent="US"
              label=""
              ariaLabel="Play the example"
              size="sm"
              variant="ghost"
            />
          </div>
          {meaningAr ? (
            <ArText as="p" className="mt-1.5 text-xs text-ink-muted">
              {meaningAr}
            </ArText>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
