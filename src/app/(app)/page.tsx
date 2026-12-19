"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  BookOpen,
  BookOpenText,
  CheckCircle2,
  Flame,
  GraduationCap,
  Headphones,
  Mic,
  NotebookPen,
  Plus,
  RefreshCw,
  Target,
} from "lucide-react";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { useStudioSession } from "@/components/layout/app-shell";
import { ArText } from "@/components/layout/bidi-text";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { WeaknessInsightDto } from "@/lib/ielts/types";
import { resolveNextStep } from "@/lib/daily-plan/next-step";
import type { DailyPlanSummary } from "@/lib/types/domain";

interface ExtendedDailyPlanSummary extends DailyPlanSummary {
  weaknessInsights?: WeaknessInsightDto[];
  benchmarkDue?: {
    isDue: boolean;
    daysSinceLast: number | null;
    lastTestDate: string | null;
  };
}

const INTERACTIVE_PASSAGE = `Before our afternoon architecture sync, the team was completely swamped with last-minute release tickets. Instead of rambling through twenty Jira items, Sara decided to cut to the chase and isolate the real bottleneck in our API hydration layer.

Once we figure out why the cold-start cache misses happen under load, we can keep the rollout plan flexible and play it by ear for Friday's deployment window. Honestly, shipping clean code calmly beats rushing a fragile hotfix every single time.`;

const emptySubscribe = () => () => {};

function getEditorialGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

async function requestDailyPlan(signal?: AbortSignal): Promise<{
  summary: ExtendedDailyPlanSummary | null;
  error: string | null;
  aborted: boolean;
}> {
  try {
    const response = await fetch("/api/daily-plan", { signal });
    const body = (await response.json().catch(() => null)) as
      | ExtendedDailyPlanSummary
      | { summary?: ExtendedDailyPlanSummary; error?: string }
      | null;

    if (!response.ok) {
      const message =
        (body && "error" in body && body.error) ||
        "Could not load today's study plan.";
      return { summary: null, error: message, aborted: false };
    }

    const resolved =
      body && "summary" in body && body.summary
        ? body.summary
        : (body as ExtendedDailyPlanSummary | null);

    return { summary: resolved, error: null, aborted: false };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { summary: null, error: null, aborted: true };
    }
    return {
      summary: null,
      error: "Network error while loading today's studio plan.",
      aborted: false,
    };
  }
}

const MORE_PRACTICE = [
  {
    href: "/speak",
    title: "Speak",
    description: "Talk for a minute and get feedback in Egyptian Arabic.",
    icon: Mic,
  },
  {
    href: "/media",
    title: "Watch & listen",
    description: "YouTube videos with tap-to-translate transcripts.",
    icon: Headphones,
  },
  {
    href: "/learn",
    title: "Lessons & grammar",
    description: "Step-by-step path from A1 to C2.",
    icon: BookOpen,
  },
  {
    href: "/ielts",
    title: "IELTS practice",
    description: "Timed writing and speaking with a band estimate.",
    icon: GraduationCap,
  },
] as const;

export default function TodayHomePage() {
  const prefersReducedMotion = useReducedMotion();
  const { profile, openQuickCapture } = useStudioSession();
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [summary, setSummary] = React.useState<ExtendedDailyPlanSummary | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const greeting = mounted ? getEditorialGreeting() : "Welcome back";

  const reloadDailyPlan = React.useCallback(async () => {
    const result = await requestDailyPlan();
    if (result.aborted) return;
    if (result.error) {
      setError(result.error);
    } else {
      setError(null);
      if (result.summary) {
        setSummary(result.summary);
      }
    }
    setLoading(false);
  }, []);

  React.useEffect(() => {
    const controller = new AbortController();
    void requestDailyPlan(controller.signal).then((result) => {
      if (result.aborted || controller.signal.aborted) return;
      if (result.error) {
        setError(result.error);
      } else {
        setError(null);
        if (result.summary) {
          setSummary(result.summary);
        }
      }
      setLoading(false);
    });

    const handleRefresh = () => {
      void reloadDailyPlan();
    };
    window.addEventListener("fluency:vocab-updated", handleRefresh);

    return () => {
      controller.abort();
      window.removeEventListener("fluency:vocab-updated", handleRefresh);
    };
  }, [reloadDailyPlan]);

  const firstName = profile?.name?.split(" ")[0] ?? "there";
  const dailyGoalMinutes = profile?.dailyGoalMinutes ?? 20;
  const targetBand = profile?.targetIeltsBand ?? 8.0;
  const weeklyTargetMinutes = dailyGoalMinutes * 7;

  const streakCount = summary?.streakCount ?? 0;
  const weeklyMinutes = summary?.weeklyMinutes ?? 0;
  const overallCefr = summary?.overallCefr ?? "B2";
  const estimatedBand = summary?.estimatedIeltsBand ?? 7.0;
  const hasBandEvidence = summary?.hasBandEvidence ?? false;
  const insights = summary?.weaknessInsights ?? [];
  const nextStep = resolveNextStep(loading, summary);

  const itemMotion = (delayIndex: number) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 10 },
          animate: { opacity: 1, y: 0 },
          transition: {
            duration: 0.32,
            delay: delayIndex * 0.06,
            ease: "easeOut" as const,
          },
        };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      {/* Greeting */}
      <motion.header {...itemMotion(0)} className="space-y-1">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          {greeting}, {firstName}
        </h1>
        <p className="text-sm text-ink-muted">
          {dailyGoalMinutes} minutes a day keeps your English moving.
        </p>
      </motion.header>

      {error ? (
        <Card className="border-danger/35 bg-danger-soft/60">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <p className="text-sm font-medium text-danger">{error}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setLoading(true);
                void reloadDailyPlan();
              }}
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {/* Next step: one clear action based on where the learner is */}
      <motion.section {...itemMotion(1)} aria-label="Your next step">
        <Card className="border-primary/30 bg-gradient-to-br from-surface via-surface to-primary-soft/50">
          <CardContent className="flex flex-col gap-5 p-5 sm:p-6">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary">
              Next step
            </span>

            {nextStep.kind === "loading" ? (
              <div className="space-y-3">
                <div className="h-7 w-2/3 rounded-lg bg-surface-muted motion-safe:animate-pulse" />
                <div className="h-4 w-full rounded bg-surface-muted motion-safe:animate-pulse" />
                <div className="h-11 w-44 rounded-xl bg-surface-muted motion-safe:animate-pulse" />
              </div>
            ) : nextStep.kind === "unknown" ? (
              <div className="space-y-3">
                <p className="text-sm text-ink-muted sm:text-base">
                  We couldn&apos;t load your plan. You can still open your review.
                </p>
                <Link
                  href="/vault"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
                >
                  Open review
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
            ) : nextStep.kind === "empty-deck" ? (
              <>
                <div className="space-y-2">
                  <h2 className="font-display text-xl font-bold text-ink sm:text-2xl">
                    Save your first words
                  </h2>
                  <ArText as="p" className="text-sm leading-relaxed text-ink-muted sm:text-base">
                    أي كلمة أو تعبير سمعته في الكورس أو في الشغل، ضيفه هنا. هنكتبلك
                    المعنى بالمصري والنطق، ونفكّرك تراجعه قبل ما تنساه.
                  </ArText>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button onClick={openQuickCapture} className="gap-2 sm:w-auto">
                    <Plus className="size-4" aria-hidden="true" />
                    Add a word
                  </Button>
                  <a
                    href="#try-reader"
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
                  >
                    Or tap words in a sample text
                  </a>
                </div>
              </>
            ) : nextStep.kind === "review" ? (
              <>
                <div className="space-y-2">
                  <h2 className="font-display text-xl font-bold text-ink sm:text-2xl">
                    Review {nextStep.due} {nextStep.due === 1 ? "card" : "cards"}
                  </h2>
                  <p className="text-sm text-ink-muted sm:text-base">
                    About {nextStep.minutes} {nextStep.minutes === 1 ? "minute" : "minutes"}.
                    These are the words you are about to forget.
                  </p>
                </div>
                <Link
                  href="/vault"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover sm:self-start"
                >
                  Start review
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <h2 className="flex items-center gap-2 font-display text-xl font-bold text-ink sm:text-2xl">
                    <CheckCircle2 className="size-6 text-success" aria-hidden="true" />
                    Reviews done for now
                  </h2>
                  <p className="text-sm text-ink-muted sm:text-base">
                    Nice. Use the rest of today&apos;s time to speak for a minute.
                  </p>
                </div>
                <Link
                  href="/speak"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover sm:self-start"
                >
                  <Mic className="size-4" aria-hidden="true" />
                  Practice speaking
                </Link>
              </>
            )}
          </CardContent>
        </Card>
      </motion.section>

      {/* The learner's own course: continue the latest lesson, or invite to add one */}
      {!loading && summary?.courseHome ? (
        <motion.section {...itemMotion(2)} aria-label="Your course">
          {summary.courseHome.continueLesson ? (
            <Card>
              <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-0.5">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                    <NotebookPen className="size-3.5 text-primary" aria-hidden="true" />
                    {summary.courseHome.continueLesson.courseTitle}
                  </span>
                  <p className="truncate font-semibold text-ink">
                    {summary.courseHome.continueLesson.lessonTitle}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {summary.courseHome.continueLesson.dueCount > 0
                      ? `${summary.courseHome.continueLesson.dueCount} to review from this lesson`
                      : summary.courseHome.continueLesson.itemCount > 0
                        ? "Nothing due from this lesson right now"
                        : "Add this lesson's words and grammar"}
                  </p>
                </div>
                <Link
                  href={
                    summary.courseHome.continueLesson.dueCount > 0
                      ? `/vault?lessonId=${summary.courseHome.continueLesson.lessonId}`
                      : `/lessons/${summary.courseHome.continueLesson.lessonId}`
                  }
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
                >
                  {summary.courseHome.continueLesson.dueCount > 0
                    ? "Review lesson"
                    : "Open lesson"}
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          ) : (
            <Link
              href="/learn?tab=course"
              className="flex items-center gap-3 rounded-2xl border border-dashed border-border-strong bg-surface p-4 text-sm transition-colors hover:bg-surface-muted"
            >
              <NotebookPen className="size-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="flex-1">
                <span className="block font-semibold text-ink">
                  {summary.courseHome.courseCount > 0
                    ? "Add your first lesson"
                    : "Taking an English course?"}
                </span>
                <span className="block text-xs text-ink-muted">
                  {summary.courseHome.courseCount > 0
                    ? "Put in the words and grammar from class to review them here."
                    : "Add it here and review each lesson's words and grammar."}
                </span>
              </span>
              <ArrowRight className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
            </Link>
          )}
        </motion.section>
      ) : null}

      {/* Compact progress strip */}
      <motion.section
        {...itemMotion(2)}
        aria-label="Your progress"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3"
      >
        <Card>
          <CardContent className="flex flex-col gap-1 p-4">
            <span className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
              <Flame className="size-3.5 text-accent-ink" aria-hidden="true" />
              Streak
            </span>
            {loading ? (
              <div className="h-7 w-16 rounded bg-surface-muted motion-safe:animate-pulse" />
            ) : (
              <span className="font-display text-2xl font-semibold text-ink">
                {streakCount}{" "}
                <span className="text-sm font-normal text-ink-muted">
                  {streakCount === 1 ? "day" : "days"}
                </span>
              </span>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex flex-col gap-2 p-4">
            <span className="text-xs font-medium text-ink-muted">This week</span>
            {loading ? (
              <div className="h-7 w-20 rounded bg-surface-muted motion-safe:animate-pulse" />
            ) : (
              <>
                <span className="font-display text-2xl font-semibold text-ink">
                  {weeklyMinutes}{" "}
                  <span className="text-sm font-normal text-ink-muted">
                    / {weeklyTargetMinutes} min
                  </span>
                </span>
                <Progress
                  value={weeklyMinutes}
                  max={weeklyTargetMinutes}
                  label="Weekly study minutes"
                />
              </>
            )}
          </CardContent>
        </Card>

        <Card className="col-span-2 sm:col-span-1">
          <CardContent className="flex flex-col gap-1 p-4">
            <span className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
              <Target className="size-3.5 text-primary" aria-hidden="true" />
              Level
            </span>
            {loading ? (
              <div className="h-7 w-24 rounded bg-surface-muted motion-safe:animate-pulse" />
            ) : hasBandEvidence ? (
              <span className="font-display text-2xl font-semibold text-ink">
                {overallCefr}{" "}
                <span className="text-sm font-normal text-ink-muted">
                  · IELTS {estimatedBand.toFixed(1)} → {targetBand.toFixed(1)}
                </span>
              </span>
            ) : (
              <Link
                href="/ielts?tab=placement"
                className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
              >
                Find your level (15 min)
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            )}
          </CardContent>
        </Card>
      </motion.section>

      {/* Weekly focus: only when it comes from the learner's own mistakes */}
      {!loading && insights.length > 0 ? (
        <motion.section {...itemMotion(3)} aria-label="This week's focus">
          <Card>
            <CardContent className="flex flex-col gap-3 p-5">
              <span className="text-xs font-semibold uppercase tracking-wider text-accent-ink">
                This week&apos;s focus
              </span>
              {summary?.weaknessFocusAr ? (
                <ArText as="p" className="text-base font-medium text-ink">
                  {summary.weaknessFocusAr}
                </ArText>
              ) : null}
              <ul className="flex flex-col divide-y divide-border/70">
                {insights.slice(0, 3).map((insight) => (
                  <li key={insight.id}>
                    <Link
                      href={insight.route}
                      className="group flex min-h-11 items-center justify-between gap-3 py-2.5 text-sm font-medium text-ink"
                    >
                      <span className="min-w-0 truncate">{insight.title}</span>
                      <ArrowRight
                        className="size-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </motion.section>
      ) : null}

      {/* More practice: simple list instead of a grid of buttons */}
      <motion.section {...itemMotion(4)} className="space-y-3">
        <h2 className="font-display text-lg font-semibold tracking-tight text-ink">
          More practice
        </h2>
        <Card>
          <ul className="flex flex-col divide-y divide-border/70">
            {MORE_PRACTICE.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="group flex min-h-16 items-center gap-3.5 px-4 py-3 transition-colors hover:bg-surface-muted/60"
                  >
                    <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-semibold text-ink">
                        {item.title}
                      </span>
                      <span className="truncate text-xs text-ink-muted">
                        {item.description}
                      </span>
                    </span>
                    <ArrowRight
                      className="size-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      </motion.section>

      {/* Sample reader */}
      <motion.section {...itemMotion(5)} id="try-reader" className="scroll-mt-20 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold tracking-tight text-ink">
              <BookOpenText className="size-4.5 text-primary" aria-hidden="true" />
              Try it: tap any word
            </h2>
            <p className="text-xs text-ink-muted">
              Tap a word for its meaning, or select a phrase to ask about it.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <AudioButton
              text={INTERACTIVE_PASSAGE}
              accent="US"
              label="Listen US"
              size="sm"
            />
            <AudioButton
              text={INTERACTIVE_PASSAGE}
              accent="UK"
              label="UK"
              size="sm"
              variant="outline"
            />
          </div>
        </div>
        <Card>
          <CardContent className="p-5 sm:p-6">
            <InteractiveText
              text={INTERACTIVE_PASSAGE}
              sourceType="home_reader"
              className="text-base sm:text-[1.05rem]"
            />
          </CardContent>
        </Card>
      </motion.section>
    </div>
  );
}
