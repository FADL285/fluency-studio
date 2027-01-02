"use client";

import * as React from "react";
import Link from "next/link";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { usePracticePlan } from "@/features/speaking/use-practice-plan";
import { cn } from "@/lib/utils";

/** Words shown before "more", so the conversation stays on the first screen. */
const FIRST_WORDS = 4;

/** The words the coach will steer the conversation to, so the learner can aim for them. */
export function PracticePlanCard({ conversationId }: { conversationId?: string }) {
  const [showAll, setShowAll] = React.useState(false);
  const [openTerm, setOpenTerm] = React.useState<string | null>(null);
  const plan = usePracticePlan(conversationId);
  // An extra: the coach works without it, so nothing is shown while it loads or when it fails.
  if (!plan || (plan.words.length === 0 && !plan.secondRound)) return null;
  const openWord = plan.words.find((word) => word.term === openTerm);

  return (
    <div className="space-y-4">
      {plan.secondRound ? <SecondRound corrections={plan.secondRound.corrections} /> : null}
      {plan.words.length > 0 ? (
        <section aria-label="Words to use" className="space-y-2">
          <div>
            <h2 className="text-sm font-semibold text-ink">Try to use these words</h2>
            {plan.lesson ? (
              <Link
                href={`/lessons/${plan.lesson.id}`}
                className="block truncate text-xs text-ink-muted underline-offset-2 hover:underline"
              >
                {plan.lesson.title}
              </Link>
            ) : null}
          </div>
          <ul className="flex flex-wrap gap-2">
            {(showAll ? plan.words : plan.words.slice(0, FIRST_WORDS)).map((word) => (
              <li key={word.term}>
                <button
                  type="button"
                  aria-pressed={word.term === openTerm}
                  onClick={() => setOpenTerm(word.term === openTerm ? null : word.term)}
                  className={cn(
                    "min-h-11 cursor-pointer rounded-full border px-3.5 text-sm font-medium transition-colors",
                    word.term === openTerm
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border bg-surface text-ink hover:border-border-strong",
                  )}
                >
                  <EnText>{word.term}</EnText>
                </button>
              </li>
            ))}
            {!showAll && plan.words.length > FIRST_WORDS ? (
              <li>
                <button
                  type="button"
                  onClick={() => setShowAll(true)}
                  className="min-h-11 cursor-pointer rounded-full px-3.5 text-sm font-semibold text-primary hover:underline"
                >
                  {plan.words.length - FIRST_WORDS} more
                </button>
              </li>
            ) : null}
          </ul>
          <div aria-live="polite">
            {openWord ? (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-muted px-3 py-1.5">
                <AudioButton
                  key={openWord.term}
                  text={openWord.term}
                  size="sm"
                  variant="ghost"
                  label=""
                  ariaLabel={`Listen to ${openWord.term}`}
                />
                <ArText as="p" className="min-w-0 flex-1 text-sm text-ink">
                  {openWord.meaningAr || "لسه مفيش معنى محفوظ للكلمة دي."}
                </ArText>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}

/** What to say better this time, on screen while the learner talks about the same things again. */
function SecondRound({ corrections }: { corrections: { correctedSentence: string }[] }) {
  return (
    <section aria-label="Second time" className="space-y-2 rounded-2xl border border-primary/30 bg-primary-soft/50 p-4">
      <h2 className="font-display text-lg font-bold text-ink">Say it again, better</h2>
      <ArText as="p" className="text-sm text-ink">
        {corrections.length > 0
          ? "اتكلم عن نفس الموضوع تاني، وحاول تقول الجمل دي زي ما هي:"
          : "اتكلم عن نفس الموضوع تاني. المرة التانية بتطلع أسهل وأسرع."}
      </ArText>
      {corrections.length > 0 ? (
        <ul className="space-y-1.5">
          {corrections.map(({ correctedSentence }) => (
            <li key={correctedSentence} className="flex items-center justify-between gap-2 rounded-xl bg-surface px-3 py-1">
              <EnText className="text-sm font-medium text-ink">{correctedSentence}</EnText>
              <AudioButton
                text={correctedSentence}
                size="sm"
                variant="ghost"
                label=""
                ariaLabel={`Listen to ${correctedSentence}`}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
