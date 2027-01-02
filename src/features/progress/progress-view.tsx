"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Flame, RefreshCw } from "lucide-react";
import { useStudioSession } from "@/components/layout/studio-session";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { errorMessage } from "@/lib/query/fetch-json";
import { useProgressQuery } from "@/lib/query/progress-queries";
import type { ProgressDay, ProgressResponse } from "@/lib/progress/types";
import { cn } from "@/lib/utils";
import { GoalRing } from "./goal-ring";
import { dateLabel, displayMinutes, practiceSummary, weekdayLabel } from "./format";
import { ReminderCard } from "./reminder-card";

function SectionTitle({ children, hint }: { children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="font-display text-base font-semibold tracking-tight text-ink">{children}</h2>
      {hint ? <span className="text-xs text-ink-muted">{hint}</span> : null}
    </div>
  );
}

function TodayHero({ data }: { data: ProgressResponse }) {
  const { today, streak, week } = data;
  const done = today.minutes >= today.goalMinutes;
  const practice = practiceSummary(today);
  return (
    <Card>
      <CardContent className="flex items-center gap-5 p-5 sm:p-6">
        <GoalRing
          value={today.minutes}
          goal={today.goalMinutes}
          size={112}
          strokeWidth={10}
          label={`${displayMinutes(today.minutes)} of ${today.goalMinutes} minutes today`}
        >
          <span className="font-display text-3xl font-semibold leading-none text-ink">
            {displayMinutes(today.minutes)}
          </span>
          <span className="mt-0.5 text-xs text-ink-muted">of {today.goalMinutes} min</span>
        </GoalRing>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="font-display text-lg font-semibold leading-snug text-ink">
            {done ? "Today's goal is done" : practice ? "Good start today" : "No practice yet today"}
          </p>
          {practice ? <p className="text-sm text-ink-muted">{practice}</p> : null}
          <p className="flex items-center gap-1.5 text-sm text-ink">
            <Flame
              className={cn("size-4", streak > 0 ? "text-accent-ink" : "text-ink-muted")}
              aria-hidden="true"
            />
            <span className="font-semibold">{streak}</span>
            <span className="text-ink-muted">{streak === 1 ? "day" : "days"} in a row</span>
          </p>
          <p className="text-xs leading-relaxed text-ink-muted">
            Last 7 days: {displayMinutes(week.minutes)} min, {week.reviews} reviews,{" "}
            {week.activeDays}/7 days
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

function ForecastCard({ data }: { data: ProgressResponse }) {
  const max = Math.max(1, ...data.forecast.map((d) => d.due));
  const tomorrow = data.forecast[1]?.due ?? 0;
  const waiting = useStudioSession().dailySummary?.newCardsWaiting ?? 0;
  const weekTotal = data.forecast.reduce((sum, d) => sum + d.due, 0);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-5">
        <SectionTitle hint={`${weekTotal} this week`}>Coming up</SectionTitle>
        <p className="-mt-2 text-sm text-ink-muted">
          {tomorrow === 0
            ? "Nothing due tomorrow."
            : `${tomorrow} ${tomorrow === 1 ? "card" : "cards"} due tomorrow.`}
          {waiting > 0
            ? ` ${waiting} of today's are new words: they start a few a day, so Review shows fewer.`
            : ""}
        </p>
        <ol className="grid h-36 grid-cols-7 items-end gap-2" aria-label="Cards due in the next 7 days">
          {data.forecast.map((day, index) => {
            const label = index === 0 ? "Today" : index === 1 ? "Tmrw" : weekdayLabel(day.day);
            const height = day.due === 0 ? 0 : Math.max(6, Math.round((day.due / max) * 100));
            return (
              <li
                key={day.day}
                className="group flex h-full flex-col items-center justify-end gap-1"
                title={`${dateLabel(day.day)}: ${day.due} due`}
                aria-label={`${label}, ${dateLabel(day.day)}: ${day.due} cards due`}
              >
                <span className="text-xs font-semibold tabular-nums text-ink">{day.due}</span>
                <span className="flex w-full max-w-9 flex-1 items-end">
                  <span
                    className={cn(
                      "block w-full rounded-t-[4px] transition-colors forced-colors:bg-[Highlight]",
                      index === 0 ? "bg-primary" : "bg-primary/55 group-hover:bg-primary/75",
                    )}
                    style={{ height: `${height}%` }}
                  />
                </span>
                <span className="h-px w-full bg-border" aria-hidden="true" />
                <span
                  className={cn(
                    "text-[0.7rem]",
                    index === 0 ? "font-semibold text-ink" : "text-ink-muted",
                  )}
                >
                  {label}
                </span>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}

/** Four steps of one hue: darker means closer to (or past) the daily goal. */
function intensity(day: ProgressDay, goal: number): number {
  if (day.minutes === 0) return 0;
  const ratio = day.minutes / Math.max(1, goal);
  if (ratio >= 1) return 4;
  if (ratio >= 0.5) return 3;
  if (ratio >= 0.2) return 2;
  return 1;
}

const LEVEL_CLASS = [
  "bg-surface-muted",
  "bg-primary/25",
  "bg-primary/50",
  "bg-primary/75",
  "bg-primary",
] as const;

function HistoryCard({ data }: { data: ProgressResponse }) {
  const goal = data.today.goalMinutes;
  const activeDays = data.history.filter((d) => d.minutes > 0).length;
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-5">
        <SectionTitle hint={`${activeDays} of ${data.history.length} days`}>Last 12 weeks</SectionTitle>
        <ol
          className="grid w-full max-w-xl grid-flow-col grid-rows-7 gap-[3px] self-center"
          style={{ gridTemplateColumns: `repeat(${Math.ceil(data.history.length / 7)}, minmax(0, 1fr))` }}
          aria-label="Study minutes per day for the last 12 weeks"
        >
          {data.history.map((day) => {
            const level = intensity(day, goal);
            const text =
              day.minutes === 0
                ? `${dateLabel(day.day)}: no practice`
                : `${dateLabel(day.day)}: ${displayMinutes(day.minutes)} min, ${day.reviews} reviews`;
            return (
              <li
                key={day.day}
                title={text}
                aria-label={text}
                className={cn(
                  "aspect-square w-full rounded-[3px] forced-colors:border forced-colors:border-[CanvasText]",
                  LEVEL_CLASS[level],
                  day.day === data.todayKey && "ring-2 ring-ink/70 ring-offset-1 ring-offset-surface",
                )}
              />
            );
          })}
        </ol>
        <div className="flex w-full max-w-xl items-center justify-between gap-3 self-center text-xs text-ink-muted">
          <span>{dateLabel(data.history[0]?.day ?? data.todayKey)}</span>
          <span className="flex items-center gap-1" aria-hidden="true">
            Less
            {LEVEL_CLASS.map((cls) => (
              <span key={cls} className={cn("size-3 rounded-[3px]", cls)} />
            ))}
            Goal
          </span>
          <span>Today</span>
        </div>
      </CardContent>
    </Card>
  );
}

const CARD_SEGMENTS = [
  { key: "new", label: "New", className: "bg-surface-muted border border-border-strong" },
  { key: "learning", label: "Learning", className: "bg-primary/30" },
  { key: "young", label: "Under 3 weeks", className: "bg-primary/60" },
  { key: "mature", label: "Long-term", className: "bg-primary" },
] as const;

function MemoryCard({ data }: { data: ProgressResponse }) {
  const { cards, retention } = data;
  const rate = retention.rate === null ? null : Math.round(retention.rate * 100);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-5">
        <SectionTitle hint="last 30 days">Memory</SectionTitle>
        <div className="flex items-baseline gap-2">
          <span className="font-display text-3xl font-semibold text-ink">
            {rate === null ? "–" : `${rate}%`}
          </span>
          <span className="text-sm text-ink-muted">
            {rate === null
              ? "remembered (no reviews of seen cards yet)"
              : `remembered across ${retention.reviews} reviews`}
          </span>
        </div>
        {cards.total > 0 ? (
          <>
            <div
              className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full"
              role="img"
              aria-label={CARD_SEGMENTS.map((s) => `${cards[s.key]} ${s.label}`).join(", ")}
            >
              {CARD_SEGMENTS.filter((s) => cards[s.key] > 0).map((s) => (
                <span
                  key={s.key}
                  className={cn("h-full first:rounded-l-full last:rounded-r-full", s.className)}
                  style={{ width: `${(cards[s.key] / cards.total) * 100}%` }}
                />
              ))}
            </div>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              {CARD_SEGMENTS.map((s) => (
                <li key={s.key} className="flex items-center gap-2">
                  <span className={cn("size-3 shrink-0 rounded-[3px]", s.className)} aria-hidden="true" />
                  <span className="text-ink-muted">{s.label}</span>
                  <span className="ml-auto font-semibold tabular-nums text-ink">{cards[s.key]}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs leading-relaxed text-ink-muted">
              Long-term means you will likely still remember the card in 3 weeks.
            </p>
          </>
        ) : (
          <p className="text-sm text-ink-muted">Save a few words and review them to see this fill up.</p>
        )}
      </CardContent>
    </Card>
  );
}

function CoursesCard({ data }: { data: ProgressResponse }) {
  const courses = data.courses.filter((c) => c.total > 0);
  if (courses.length === 0) return null;
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-5">
        <SectionTitle hint="learned = remembered for a week or more">Your courses</SectionTitle>
        <ul className="flex flex-col gap-4">
          {courses.map((course) => (
            <li key={course.id} className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <Link href={`/courses/${course.id}`} className="truncate font-semibold text-ink hover:underline">
                  {course.title}
                </Link>
                <span className="shrink-0 tabular-nums text-ink-muted">
                  {course.learned}/{course.total} learned
                </span>
              </div>
              <Progress value={course.learned} max={course.total} label={`${course.title}: learned items`} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function ProgressSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading progress">
      {[160, 220, 200].map((h) => (
        <div key={h} className="rounded-2xl bg-surface-muted motion-safe:animate-pulse" style={{ height: h }} />
      ))}
    </div>
  );
}

export function ProgressView() {
  const query = useProgressQuery();
  const { data } = query;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">Progress</h1>
        <p className="text-sm text-ink-muted">
          What you reviewed, what&apos;s coming, and what you now remember.
        </p>
      </header>

      {query.isError && !data ? (
        <Card className="border-danger/35 bg-danger-soft/60">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <p className="text-sm font-medium text-danger">
              {errorMessage(query.error, "Could not load your progress.")}
            </p>
            <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {data ? (
        <>
          <TodayHero data={data} />
          {data.readyNow > 0 ? (
            <Link
              href="/vault"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover"
            >
              Review {data.readyNow} {data.readyNow === 1 ? "card" : "cards"} now
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          ) : null}
          <div className="grid gap-5 lg:grid-cols-2">
            <ForecastCard data={data} />
            <MemoryCard data={data} />
          </div>
          <HistoryCard data={data} />
          <CoursesCard data={data} />
        </>
      ) : query.isPending ? (
        <ProgressSkeleton />
      ) : null}

      <ReminderCard />
    </div>
  );
}
