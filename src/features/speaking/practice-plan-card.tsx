"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Target } from "lucide-react";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Card, CardContent } from "@/components/ui/card";
import { fetchJson } from "@/lib/query/fetch-json";
import { queryKeys } from "@/lib/query/keys";
import type { PracticePlan } from "@/lib/speaking/practice-plan";

/** The words the coach will steer the conversation to, so the learner can aim for them. */
export function PracticePlanCard() {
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

  return (
    <Card className="border-primary/30">
      <CardContent className="flex flex-col gap-3 p-4 sm:p-5">
        <div className="space-y-0.5">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
            <Target className="size-3.5" aria-hidden="true" />
            Try to use these words
          </span>
          {plan.lesson ? (
            <Link
              href={`/lessons/${plan.lesson.id}`}
              className="block font-semibold text-ink underline-offset-2 hover:underline"
            >
              {plan.lesson.title}
            </Link>
          ) : null}
          <ArText as="p" className="text-xs text-ink-muted">
            الكوتش هيسألك أسئلة تخليك تستخدم الكلمات دي. مش لازم كلها، كلمتين أو تلاتة كفاية.
          </ArText>
        </div>
        <ul className="flex flex-wrap gap-2">
          {plan.words.map((word) => (
            <li key={word.term} className="rounded-xl border border-border bg-surface-muted/50 px-3 py-1.5">
              <EnText className="block text-sm font-semibold text-ink">{word.term}</EnText>
              {word.meaningAr ? (
                <ArText className="block max-w-56 truncate text-xs text-ink-muted">{word.meaningAr}</ArText>
              ) : null}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
