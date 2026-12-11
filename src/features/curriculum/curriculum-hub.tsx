"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Clock3,
  Loader2,
  PlayCircle,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { CurriculumLevelSummary } from "@/lib/curriculum/store";
import type { CurriculumUnitDto } from "@/lib/curriculum/types";
import type { CefrLevel } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

const CEFR_FILTERS: Array<"ALL" | CefrLevel> = [
  "ALL",
  "A1",
  "A2",
  "B1",
  "B2",
  "C1",
  "C2",
];

const CEFR_DESCRIPTIONS: Record<CefrLevel, string> = {
  A1: "Foundations",
  A2: "Everyday Basics",
  B1: "Independent Flow",
  B2: "Fluency & Work",
  C1: "Nuance & Precision",
  C2: "Mastery",
};

interface CurriculumResponse {
  units: CurriculumUnitDto[];
  summaryByLevel: CurriculumLevelSummary[];
}

function getSourceShortLabel(label: string): string {
  const head = label.split("—")[0]?.trim();
  return head || label;
}

export function CurriculumHub() {
  const [units, setUnits] = React.useState<CurriculumUnitDto[]>([]);
  const [summaryByLevel, setSummaryByLevel] = React.useState<
    CurriculumLevelSummary[]
  >([]);
  const [selectedCefr, setSelectedCefr] = React.useState<"ALL" | CefrLevel>(
    "ALL",
  );
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadToken, setReloadToken] = React.useState(0);

  React.useEffect(() => {
    const controller = new AbortController();

    async function loadPath() {
      try {
        const response = await fetch("/api/curriculum?track=general", {
          signal: controller.signal,
        });
        const body = (await response.json().catch(() => null)) as
          | CurriculumResponse
          | { error?: string }
          | null;

        if (!response.ok) {
          const message =
            (body && "error" in body && body.error) ||
            "Could not load the A1–C2 curriculum path.";
          setError(message);
          setIsLoading(false);
          return;
        }

        const data = body as CurriculumResponse;
        setUnits(data.units ?? []);
        setSummaryByLevel(data.summaryByLevel ?? []);
        setError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setError("Network error while loading curriculum units.");
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    void loadPath();
    return () => controller.abort();
  }, [reloadToken]);

  const filteredUnits = React.useMemo(() => {
    if (selectedCefr === "ALL") return units;
    return units.filter((unit) => unit.cefrLevel === selectedCefr);
  }, [selectedCefr, units]);

  const totalUnits = units.length;
  const completedCount = units.filter((u) => u.status === "completed").length;
  const overallPercent =
    totalUnits > 0 ? Math.round((completedCount / totalUnits) * 100) : 0;

  if (isLoading) {
    return (
      <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-surface p-8 text-center">
        <Loader2
          className="size-6 animate-spin text-primary"
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-ink">
          Loading your A1 → C2 structured path...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-3 p-6">
          <p className="text-sm font-medium text-danger">{error}</p>
          <Button
            variant="outline"
            size="md"
            onClick={() => {
              setIsLoading(true);
              setError(null);
              setReloadToken((n) => n + 1);
            }}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Try Again
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Overall & Per-Level Progress Overview */}
      <Card>
        <CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="primary" className="gap-1">
                <Sparkles className="size-3" aria-hidden="true" />
                Guided CEFR Ladder
              </Badge>
              <Badge variant="mono">
                {completedCount}/{totalUnits} completed
              </Badge>
            </div>
            <CardTitle>A1 → C2 Complete Roadmap</CardTitle>
            <CardDescription>
              <ArText>
                مسار متدرج من الأساسيات لحد الطلاقة المتقدمة — كل وحدة فيها شرح
                قواعد بالعامية المصرية، أخطاء شائعة، نطق IPA، وكويز إتقان.
              </ArText>
            </CardDescription>
          </div>
          <div className="w-full space-y-1.5 sm:w-56">
            <div className="flex items-center justify-between text-xs font-medium">
              <span className="text-ink-muted">Overall Mastery</span>
              <span className="font-mono text-primary">{overallPercent}%</span>
            </div>
            <Progress value={overallPercent} label="Overall A1 to C2 mastery" />
          </div>
        </CardHeader>

        <CardContent className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {summaryByLevel.map((level) => {
            const isSelected = selectedCefr === level.cefrLevel;
            return (
              <button
                key={level.cefrLevel}
                type="button"
                onClick={() =>
                  setSelectedCefr(isSelected ? "ALL" : level.cefrLevel)
                }
                aria-pressed={isSelected}
                className={cn(
                  "flex min-h-11 cursor-pointer flex-col gap-2 rounded-xl border p-3 text-left transition-colors",
                  isSelected
                    ? "border-primary bg-primary-soft/60"
                    : "border-border bg-surface-muted/40 hover:border-border-strong hover:bg-surface-muted",
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-display text-sm font-bold text-ink">
                    {level.cefrLevel}
                  </span>
                  <span className="font-mono text-[11px] text-ink-muted">
                    {level.completedUnits}/{level.totalUnits}
                  </span>
                </div>
                <Progress
                  value={level.percentComplete}
                  className="h-1.5"
                  label={`${level.cefrLevel} progress`}
                />
                <span className="truncate text-[11px] text-ink-muted">
                  {CEFR_DESCRIPTIONS[level.cefrLevel]}
                </span>
              </button>
            );
          })}
        </CardContent>
      </Card>

      {/* CEFR Filter Pills */}
      <div
        role="group"
        aria-label="Filter units by CEFR level"
        className="flex flex-wrap items-center gap-2"
      >
        {CEFR_FILTERS.map((filter) => {
          const active = selectedCefr === filter;
          const count =
            filter === "ALL"
              ? units.length
              : units.filter((u) => u.cefrLevel === filter).length;
          return (
            <button
              key={filter}
              type="button"
              onClick={() => setSelectedCefr(filter)}
              aria-pressed={active}
              className={cn(
                "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition-colors",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink",
              )}
            >
              <span>{filter === "ALL" ? "All Levels" : filter}</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 font-mono text-[10px]",
                  active
                    ? "bg-primary-foreground/20 text-primary-foreground"
                    : "bg-surface-muted text-ink-muted",
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Unit Cards */}
      {filteredUnits.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-center text-sm text-ink-muted">
            No units matched this CEFR filter yet.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredUnits.map((unit) => {
            const isCompleted = unit.status === "completed";
            const isInProgress = unit.status === "in_progress";

            return (
              <Card
                key={unit.id}
                interactive
                className="flex flex-col justify-between"
              >
                <CardHeader className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="primary" className="font-mono">
                        {unit.cefrLevel} · #{unit.orderIndex}
                      </Badge>
                      {isCompleted ? (
                        <Badge variant="success" className="gap-1">
                          <CheckCircle2 className="size-3" aria-hidden="true" />
                          Completed
                          {typeof unit.quizScore === "number"
                            ? ` (${unit.quizScore}%)`
                            : ""}
                        </Badge>
                      ) : isInProgress ? (
                        <Badge variant="accent" className="gap-1">
                          <Clock3 className="size-3" aria-hidden="true" />
                          In Progress
                        </Badge>
                      ) : (
                        <Badge variant="outline">Not Started</Badge>
                      )}
                    </div>

                    {unit.youtubeVideoId ? (
                      <Badge variant="outline" className="gap-1 text-[11px]">
                        <PlayCircle
                          className="size-3 text-primary"
                          aria-hidden="true"
                        />
                        Video
                      </Badge>
                    ) : null}
                  </div>

                  <CardTitle className="text-lg leading-snug">
                    <EnText>{unit.title}</EnText>
                  </CardTitle>

                  <ArText
                    as="p"
                    className="text-sm leading-relaxed text-ink-muted"
                  >
                    {unit.descriptionAr}
                  </ArText>
                </CardHeader>

                <CardContent className="space-y-3">
                  <div className="rounded-xl border border-border bg-surface-muted/50 p-3 space-y-1.5">
                    <div className="flex items-start gap-2 text-xs">
                      <BookOpenCheck
                        className="mt-0.5 size-3.5 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                      <EnText className="font-medium text-ink">
                        {unit.grammarFocus}
                      </EnText>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pl-5">
                      <span className="text-[11px] font-medium text-ink-muted">
                        IPA Focus:
                      </span>
                      <EnText className="font-mono text-[11px] text-primary">
                        {unit.ipaFocus}
                      </EnText>
                    </div>
                  </div>

                  {unit.sourceReferences.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {unit.sourceReferences.map((source) => (
                        <Badge
                          key={source.url}
                          variant="outline"
                          className="text-[11px] font-normal"
                        >
                          {getSourceShortLabel(source.label)}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </CardContent>

                <CardFooter className="justify-between">
                  <span className="text-xs text-ink-muted">
                    {unit.vocab.length} vocab · {unit.quiz.length} quiz items
                  </span>
                  <Link
                    href={`/learn/${encodeURIComponent(unit.id)}`}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover"
                  >
                    <span>
                      {isCompleted
                        ? "Review Lesson"
                        : isInProgress
                          ? "Continue Lesson"
                          : "Start Lesson"}
                    </span>
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
