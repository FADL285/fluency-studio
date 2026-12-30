"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { fetchJson } from "@/lib/query/fetch-json";
import { queryKeys } from "@/lib/query/keys";
import type { PracticePlan } from "@/lib/speaking/practice-plan";
import { cn } from "@/lib/utils";

/** The words the coach will steer the conversation to, so the learner can aim for them. */
export function PracticePlanCard() {
  const [openTerm, setOpenTerm] = React.useState<string | null>(null);
  const { data } = useQuery({
    queryKey: queryKeys.speakingPlan(),
    queryFn: ({ signal }) =>
      fetchJson<{ plan: PracticePlan | null }>("/api/speaking/plan", {
        signal,
        fallbackMessage: "Could not load today's speaking plan.",
      }),
  });
  const plan = data?.plan;
  // An extra: the coach works without it, so nothing is shown while it loads or when it fails.
  if (!plan || plan.words.length === 0) return null;
  const openWord = plan.words.find((word) => word.term === openTerm);

  return (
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
        {plan.words.map((word) => (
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
  );
}
