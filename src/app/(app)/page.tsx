"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  BookOpenText,
  CalendarClock,
  Clock,
  Flame,
  GraduationCap,
  Headphones,
  Layers,
  Mic,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
} from "lucide-react";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { useStudioSession } from "@/components/layout/app-shell";
import { ArText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { WeaknessInsightDto } from "@/lib/ielts/types";
import type { DailyPlanSummary } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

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

  const firstName = profile?.name?.split(" ")[0] ?? "Scholar";
  const targetBand = profile?.targetIeltsBand ?? 8.0;
  const weeklyTargetMinutes = (profile?.dailyGoalMinutes ?? 20) * 7;

  const dueCount = summary?.dueCardsCount ?? 0;
  const streakCount = summary?.streakCount ?? 0;
  const weeklyMinutes = summary?.weeklyMinutes ?? 0;
  const overallCefr = summary?.overallCefr ?? "B2";
  const estimatedBand = summary?.estimatedIeltsBand ?? 7.0;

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
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      {/* Editorial Greeting Header */}
      <motion.section
        {...itemMotion(0)}
        className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between"
      >
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="primary" className="gap-1">
              <Sparkles className="size-3" aria-hidden="true" />
              Today’s Studio Plan
            </Badge>
            <Badge variant="mono">
              {overallCefr} · Band {estimatedBand.toFixed(1)} →{" "}
              {targetBand.toFixed(1)}
            </Badge>
            {summary?.benchmarkDue?.isDue ? (
              <Link href="/ielts?tab=placement" className="inline-flex">
                <Badge
                  variant="accent"
                  className="gap-1 transition-opacity hover:opacity-85"
                >
                  <CalendarClock className="size-3" aria-hidden="true" />
                  Monthly EF SET Due
                  {summary.benchmarkDue.daysSinceLast !== null
                    ? ` · ${summary.benchmarkDue.daysSinceLast}d ago`
                    : ""}
                </Badge>
              </Link>
            ) : null}
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            {greeting}, {firstName}
          </h1>
          <p className="max-w-xl text-sm text-ink-muted leading-relaxed sm:text-base">
            Twenty focused minutes for natural flow, sharper recall, and Band{" "}
            {targetBand.toFixed(1)} precision.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={openQuickCapture} className="gap-2">
            <Plus className="size-4" aria-hidden="true" />
            Quick Capture
          </Button>
          <Link
            href="/vault"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover"
          >
            Start Reviews
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </motion.section>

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

      {/* Metrics & Weakness Focus Bento */}
      <motion.section
        {...itemMotion(1)}
        aria-label="Study metrics and weakness focus"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-12"
      >
        {/* Daily Streak */}
        <Card className="lg:col-span-4">
          <CardContent className="flex h-full flex-col justify-between gap-4 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Daily Streak
              </span>
              <span className="inline-flex size-9 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
                <Flame className="size-5" aria-hidden="true" />
              </span>
            </div>

            {loading ? (
              <div className="space-y-2">
                <div className="h-9 w-24 rounded-lg bg-surface-muted motion-safe:animate-pulse" />
                <div className="h-4 w-36 rounded bg-surface-muted motion-safe:animate-pulse" />
              </div>
            ) : (
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-3xl font-semibold text-ink">
                    {streakCount}
                  </span>
                  <span className="text-sm text-ink-muted">
                    {streakCount === 1 ? "day" : "days"}
                  </span>
                </div>
                <ArText
                  as="p"
                  className="mt-1.5 text-xs text-ink-muted"
                >
                  {streakCount > 0
                    ? "عاش! الاستمرارية أهم من الكمال."
                    : "ابدأ النهارده بكارت واحد بس."}
                </ArText>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Weekly Study Minutes */}
        <Card className="lg:col-span-4">
          <CardContent className="flex h-full flex-col justify-between gap-4 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Weekly Rhythm
              </span>
              <span className="inline-flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <Clock className="size-5" aria-hidden="true" />
              </span>
            </div>

            {loading ? (
              <div className="space-y-2.5">
                <div className="h-9 w-28 rounded-lg bg-surface-muted motion-safe:animate-pulse" />
                <div className="h-2.5 w-full rounded-full bg-surface-muted motion-safe:animate-pulse" />
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-3xl font-semibold text-ink">
                      {weeklyMinutes}
                    </span>
                    <span className="text-sm text-ink-muted">
                      / {weeklyTargetMinutes} min
                    </span>
                  </div>
                </div>
                <Progress
                  value={weeklyMinutes}
                  max={weeklyTargetMinutes}
                  label="Weekly study minutes progress"
                />
              </div>
            )}
          </CardContent>
        </Card>

        {/* CEFR & Target IELTS Band */}
        <Card className="sm:col-span-2 lg:col-span-4">
          <CardContent className="flex h-full flex-col justify-between gap-4 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                CEFR &amp; IELTS Target
              </span>
              <span className="inline-flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <Target className="size-5" aria-hidden="true" />
              </span>
            </div>

            {loading ? (
              <div className="space-y-2.5">
                <div className="h-9 w-32 rounded-lg bg-surface-muted motion-safe:animate-pulse" />
                <div className="h-2.5 w-full rounded-full bg-surface-muted motion-safe:animate-pulse" />
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-3xl font-semibold text-ink">
                      {estimatedBand.toFixed(1)}
                    </span>
                    <span className="text-xs font-medium text-ink-muted">
                      Goal {targetBand.toFixed(1)}
                    </span>
                  </div>
                  <Badge variant="primary" className="font-mono">
                    {overallCefr}
                  </Badge>
                </div>
                <Progress
                  value={Math.max(0, estimatedBand - 4) * 20}
                  max={Math.max(20, (targetBand - 4) * 20)}
                  label="IELTS target band progress"
                />
              </div>
            )}
          </CardContent>
        </Card>

        {/* Egyptian Arabic Weakness Focus Card */}
        <Card className="sm:col-span-2 lg:col-span-12 border-primary/25 bg-gradient-to-br from-surface via-surface to-primary-soft/45">
          <CardContent className="flex flex-col gap-4 p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="accent">Weakness-First Coaching · تركيز الأسبوع</Badge>
                  {summary?.benchmarkDue?.isDue ? (
                    <Link href="/ielts?tab=placement">
                      <Badge variant="outline" className="gap-1 border-accent/40 text-accent-ink hover:bg-accent-soft/50">
                        <CalendarClock className="size-3" aria-hidden="true" />
                        Take Monthly 15m EF SET
                      </Badge>
                    </Link>
                  ) : null}
                </div>
                {loading ? (
                  <div className="mt-2 space-y-2">
                    <div className="h-5 w-4/5 rounded bg-surface-muted motion-safe:animate-pulse" />
                    <div className="h-4 w-2/3 rounded bg-surface-muted motion-safe:animate-pulse" />
                  </div>
                ) : (
                  <ArText
                    as="p"
                    className="pt-1 text-base font-medium text-ink sm:text-lg"
                  >
                    {summary?.weaknessFocusAr ||
                      "ركّز الأسبوع ده على ربط الجمل بـ connectors طبيعية وتثبيت حروف الجر مع الـ phrasal verbs في كلامك اليومي."}
                  </ArText>
                )}
              </div>

              <div className="flex shrink-0 flex-wrap gap-2">
                <Link
                  href="/learn"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
                >
                  A1–C2 &amp; Grammar
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
                <Link
                  href="/ielts"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-primary/30 bg-primary-soft px-3.5 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/15"
                >
                  IELTS &amp; EF SET
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>

            {!loading &&
            summary?.weaknessInsights &&
            summary.weaknessInsights.length > 0 ? (
              <div className="grid gap-3 border-t border-border/70 pt-3 sm:grid-cols-3">
                {summary.weaknessInsights.slice(0, 3).map((insight, idx) => (
                  <Link
                    key={insight.id}
                    href={insight.route}
                    className="group flex flex-col justify-between gap-2 rounded-xl border border-border bg-surface/90 p-3.5 transition-colors hover:border-primary/40 hover:bg-surface"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline" className="text-[10px] uppercase">
                          #{idx + 1} · {insight.category}
                        </Badge>
                        <ArrowRight
                          className="size-3.5 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="text-xs font-semibold text-ink">
                        {insight.title}
                      </p>
                      <ArText
                        as="p"
                        className="line-clamp-2 text-[11px] leading-relaxed text-ink-muted"
                      >
                        {insight.summaryAr}
                      </ArText>
                    </div>
                    {insight.exampleMistakes[0] ? (
                      <p className="truncate rounded-md bg-surface-muted px-2 py-1 font-mono text-[10px] text-ink-muted">
                        {insight.exampleMistakes[0]}
                      </p>
                    ) : null}
                  </Link>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </motion.section>

      {/* Today's 3-Step Routine */}
      <motion.section {...itemMotion(2)} className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xl font-semibold tracking-tight text-ink">
            Today’s 3-Step Routine
          </h2>
          <span className="text-xs font-medium text-ink-muted">
            ~25 min total
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {/* Step 1: Due FSRS Reviews */}
          <Card interactive className="flex flex-col justify-between">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-mono font-semibold text-primary">
                  STEP 01
                </span>
                <Badge variant={dueCount > 0 ? "accent" : "success"}>
                  {loading ? "…" : `${dueCount} due`}
                </Badge>
              </div>
              <CardTitle className="mt-1 flex items-center gap-2 text-base">
                <Layers className="size-4 text-primary" aria-hidden="true" />
                Due FSRS Reviews
              </CardTitle>
              <CardDescription>
                Active recall with Struggle Signal priority &amp; US/UK audio.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              <Link
                href="/vault"
                className={cn(
                  "inline-flex min-h-11 w-full items-center justify-between rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors",
                  dueCount > 0
                    ? "bg-primary text-primary-foreground hover:bg-primary-hover"
                    : "border border-border bg-surface-muted text-ink hover:border-border-strong",
                )}
              >
                <span>Open Vault</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </CardContent>
          </Card>

          {/* Step 2: Speaking & Shadowing Drill */}
          <Card interactive className="flex flex-col justify-between">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-mono font-semibold text-primary">
                  STEP 02
                </span>
                <Badge variant="outline">10 min</Badge>
              </div>
              <CardTitle className="mt-1 flex items-center gap-2 text-base">
                <Mic className="size-4 text-primary" aria-hidden="true" />
                Speaking &amp; Shadowing
              </CardTitle>
              <CardDescription>
                Record a 60s response &amp; get Egyptian Arabic delivery coaching.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              <Link
                href="/speak"
                className="inline-flex min-h-11 w-full items-center justify-between rounded-xl border border-border-strong bg-surface px-3.5 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
              >
                <span>Enter Voice Lab</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </CardContent>
          </Card>

          {/* Step 3: Media Immersion or IELTS Drill */}
          <Card interactive className="flex flex-col justify-between">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-mono font-semibold text-primary">
                  STEP 03
                </span>
                <Badge variant="outline">10 min</Badge>
              </div>
              <CardTitle className="mt-1 flex items-center gap-2 text-base">
                <Headphones className="size-4 text-primary" aria-hidden="true" />
                Immersion &amp; IELTS
              </CardTitle>
              <CardDescription>
                Interactive YouTube transcripts or timed Band 8+ drills.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2 pt-0">
              <Link
                href="/media"
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border-strong bg-surface px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
              >
                <Headphones className="size-3.5 text-primary" aria-hidden="true" />
                Media
              </Link>
              <Link
                href="/ielts"
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border-strong bg-surface px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
              >
                <GraduationCap
                  className="size-3.5 text-primary"
                  aria-hidden="true"
                />
                IELTS
              </Link>
            </CardContent>
          </Card>
        </div>
      </motion.section>

      {/* Interactive Reading Card */}
      <motion.section {...itemMotion(3)}>
        <Card className="overflow-hidden border-border-strong/70">
          <CardHeader className="border-b border-border/80 bg-surface-muted/45">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="primary" className="gap-1">
                    <BookOpenText className="size-3" aria-hidden="true" />
                    Interactive Reader
                  </Badge>
                  <Badge variant="outline">B2 → C1 Tech Standup</Badge>
                </div>
                <CardTitle className="text-xl">
                  Try Tap-to-Translate &amp; Highlight-to-Ask-AI
                </CardTitle>
                <CardDescription>
                  Tap any underlined word for Egyptian Arabic meaning &amp;
                  audio, or drag-select a phrase like{" "}
                  <span className="font-mono text-xs text-ink">
                    cut to the chase
                  </span>{" "}
                  or{" "}
                  <span className="font-mono text-xs text-ink">
                    play it by ear
                  </span>{" "}
                  for Ask AI, Examples &amp; Micro-Drills.
                </CardDescription>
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
          </CardHeader>

          <CardContent className="p-5 sm:p-7">
            <InteractiveText
              text={INTERACTIVE_PASSAGE}
              sourceType="home_reader"
              className="max-w-3xl text-base sm:text-[1.08rem]"
            />
          </CardContent>
        </Card>
      </motion.section>
    </div>
  );
}
