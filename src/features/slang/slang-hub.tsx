"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  Coffee,
  Eye,
  Headphones,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type {
  CurriculumUnitDto,
  CurriculumVocabSeed,
} from "@/lib/curriculum/types";
import type { CaptureResponse, RegisterType } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

type RegionFilter = "ALL" | "US" | "UK" | "Both";
type RegisterFilter = "ALL" | "work_safe" | "casual_only";
type ContrastViewMode = "compare" | "native" | "formal";

interface MicroQuizQuestion {
  id: string;
  audioText: string;
  accent: "US" | "UK";
  promptEn: string;
  options: Array<{ label: string; value: string }>;
  correctValue: string;
  explanationAr: string;
}

function parseFormalContrast(raw?: string): {
  formal: string | null;
  native: string | null;
} {
  if (!raw?.trim()) {
    return { formal: null, native: null };
  }
  const parts = raw.split("->");
  if (parts.length < 2) {
    return { formal: null, native: raw.trim() };
  }
  const formal = parts[0].replace(/^Textbook:\s*/i, "").trim();
  const native = parts
    .slice(1)
    .join("->")
    .replace(/^Native:\s*/i, "")
    .trim();
  return { formal: formal || null, native: native || null };
}

function buildRegisterMicroQuiz(
  units: CurriculumUnitDto[],
): MicroQuizQuestion[] {
  const questions: MicroQuizQuestion[] = [];

  for (const unit of units) {
    for (const item of unit.vocab) {
      if (item.register !== "work_safe" && item.register !== "casual_only") {
        continue;
      }
      const isWorkSafe = item.register === "work_safe";
      questions.push({
        id: `reg-${unit.id}-${item.term}`,
        audioText: item.exampleEn,
        accent: item.region === "UK" ? "UK" : "US",
        promptEn: `Listen & check the register: Is "${item.term}" safe for a team standup or casual/friends only?`,
        options: [
          { label: "Safe at Work (Standups / Slack)", value: "work_safe" },
          { label: "Friends / Casual Only", value: "casual_only" },
        ],
        correctValue: item.register,
        explanationAr: isWorkSafe
          ? `"${item.term}" معناها (${item.meaningAr}) ومناسبة تماماً لشغل التيم والاجتماعات اليومية (Safe at Work).`
          : `"${item.term}" معناها (${item.meaningAr}) ودي عامية قريبة أكتر للأصحاب والدردشة غير الرسمية (Friends / Casual Only) — تجنبها في الإيميلات الرسمية.`,
      });
    }
  }

  return questions.slice(0, 6);
}

function RegisterBadge({ register }: { register?: RegisterType }) {
  if (register === "casual_only") {
    return (
      <Badge variant="danger" className="gap-1 text-[11px]">
        <Coffee className="size-3" aria-hidden="true" />
        Friends / Casual Only
      </Badge>
    );
  }
  if (register === "formal") {
    return (
      <Badge variant="accent" className="text-[11px]">
        Formal
      </Badge>
    );
  }
  return (
    <Badge variant="primary" className="gap-1 text-[11px]">
      <ShieldCheck className="size-3" aria-hidden="true" />
      Safe at Work
    </Badge>
  );
}

export function SlangHub() {
  const [units, setUnits] = React.useState<CurriculumUnitDto[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadToken, setReloadToken] = React.useState(0);

  const [regionFilter, setRegionFilter] = React.useState<RegionFilter>("ALL");
  const [registerFilter, setRegisterFilter] =
    React.useState<RegisterFilter>("ALL");
  const [viewMode, setViewMode] = React.useState<ContrastViewMode>("compare");
  const [flippedCards, setFlippedCards] = React.useState<
    Record<string, boolean>
  >({});

  // Save to FSRS state
  const [savingTerms, setSavingTerms] = React.useState<Record<string, boolean>>(
    {},
  );
  const [savedTerms, setSavedTerms] = React.useState<Record<string, boolean>>(
    {},
  );

  // Micro-quiz state
  const [quizIndex, setQuizIndex] = React.useState(0);
  const [quizChoice, setQuizChoice] = React.useState<string | null>(null);
  const [quizScoreCount, setQuizScoreCount] = React.useState(0);
  const [quizAttemptedCount, setQuizAttemptedCount] = React.useState(0);

  React.useEffect(() => {
    const controller = new AbortController();

    async function loadSlang() {
      try {
        const response = await fetch("/api/curriculum?track=slang", {
          signal: controller.signal,
        });
        const body = (await response.json().catch(() => null)) as
          | { units?: CurriculumUnitDto[]; error?: string }
          | null;

        if (!response.ok) {
          setError(body?.error ?? "Could not load Native Slang units.");
          setIsLoading(false);
          return;
        }

        setUnits(body?.units ?? []);
        setError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setError("Network error while loading Native Slang track.");
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    void loadSlang();
    return () => controller.abort();
  }, [reloadToken]);

  const microQuiz = React.useMemo(() => buildRegisterMicroQuiz(units), [units]);
  const activeQuizQuestion =
    microQuiz.length > 0 ? microQuiz[quizIndex % microQuiz.length] : null;

  const filteredUnits = React.useMemo(() => {
    return units
      .map((unit) => {
        const matchingVocab = unit.vocab.filter((item) => {
          if (
            regionFilter !== "ALL" &&
            (item.region ?? "Both") !== regionFilter
          ) {
            return false;
          }
          if (
            registerFilter !== "ALL" &&
            (item.register ?? "work_safe") !== registerFilter
          ) {
            return false;
          }
          return true;
        });
        return { ...unit, vocab: matchingVocab };
      })
      .filter((unit) => unit.vocab.length > 0);
  }, [registerFilter, regionFilter, units]);

  const handleSaveSlang = async (
    unit: CurriculumUnitDto,
    item: CurriculumVocabSeed,
  ) => {
    const key = item.term.toLowerCase();
    setSavingTerms((prev) => ({ ...prev, [key]: true }));
    try {
      const response = await fetch("/api/vocab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          term: item.term,
          type: "slang",
          ipa: item.ipa,
          primaryMeaningAr: item.meaningAr,
          register: item.register ?? "work_safe",
          region: item.region ?? "Both",
          nuanceAr: item.formalContrastEn
            ? `مقارنة النيتف: ${item.formalContrastEn}`
            : undefined,
          cefrLevel: unit.cefrLevel,
          sourceType: "slang_hub",
          contextSentence: item.exampleEn,
          examples: [
            {
              sentenceEn: item.exampleEn,
              meaningAr: item.exampleAr,
              contextTag: "slang",
            },
          ],
          tags: [
            "slang",
            (item.region ?? "Both").toLowerCase(),
            item.register ?? "work_safe",
          ],
        }),
      });

      const body = (await response.json().catch(() => null)) as
        | CaptureResponse
        | { error?: string }
        | null;

      if (!response.ok || !body || !("item" in body)) {
        toast.error(
          (body && "error" in body && body.error) ||
            "Could not save slang card.",
        );
        return;
      }

      setSavedTerms((prev) => ({ ...prev, [key]: true }));
      toast.success(body.toastMessage);
    } catch {
      toast.error("Network error while saving slang card.");
    } finally {
      setSavingTerms((prev) => ({ ...prev, [key]: false }));
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-surface p-8 text-center">
        <Loader2
          className="size-6 animate-spin text-primary"
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-ink">
          Loading US &amp; UK Native Slang studio...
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
            onClick={() => {
              setIsLoading(true);
              setError(null);
              setReloadToken((n) => n + 1);
            }}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Quick Register & Listening Micro-Quiz */}
      {activeQuizQuestion ? (
        <Card className="border-primary/25">
          <CardHeader className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="accent" className="gap-1">
                <Headphones className="size-3" aria-hidden="true" />
                Register &amp; Listening Micro-Quiz
              </Badge>
              <Badge variant="mono">
                {quizScoreCount}/{quizAttemptedCount} right · Item{" "}
                {(quizIndex % microQuiz.length) + 1}/{microQuiz.length}
              </Badge>
            </div>
            <CardTitle className="text-lg">
              Safe at Work or Friends Only?
            </CardTitle>
            <CardDescription>
              Train your ear for US/UK natural speech and learn when an idiom
              belongs in a standup vs. casual chat.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted/50 p-3.5">
              <EnText className="text-sm font-medium text-ink">
                {activeQuizQuestion.promptEn}
              </EnText>
              <AudioButton
                text={activeQuizQuestion.audioText}
                accent={activeQuizQuestion.accent}
                label={`Listen (${activeQuizQuestion.accent})`}
                size="sm"
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {activeQuizQuestion.options.map((opt) => {
                const picked = quizChoice === opt.value;
                const answered = quizChoice !== null;
                const isCorrect = opt.value === activeQuizQuestion.correctValue;

                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={answered}
                    onClick={() => {
                      setQuizChoice(opt.value);
                      setQuizAttemptedCount((c) => c + 1);
                      if (opt.value === activeQuizQuestion.correctValue) {
                        setQuizScoreCount((c) => c + 1);
                      }
                    }}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-left text-xs font-semibold transition-colors",
                      !answered &&
                        "border-border bg-surface text-ink hover:border-primary/50 hover:bg-primary-soft/30",
                      answered &&
                        isCorrect &&
                        "border-success bg-success-soft text-success",
                      answered &&
                        picked &&
                        !isCorrect &&
                        "border-danger bg-danger-soft text-danger",
                      answered &&
                        !picked &&
                        !isCorrect &&
                        "border-border bg-surface/60 text-ink-muted",
                    )}
                  >
                    <span>{opt.label}</span>
                    {answered && isCorrect ? (
                      <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                    ) : answered && picked && !isCorrect ? (
                      <XCircle className="size-4 shrink-0" aria-hidden="true" />
                    ) : null}
                  </button>
                );
              })}
            </div>

            {quizChoice !== null ? (
              <div className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary-soft/50 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <ArText as="p" className="text-xs leading-relaxed text-ink">
                  {activeQuizQuestion.explanationAr}
                </ArText>
                <Button
                  variant="primary"
                  size="sm"
                  className="shrink-0"
                  onClick={() => {
                    setQuizChoice(null);
                    setQuizIndex((i) => (i + 1) % microQuiz.length);
                  }}
                >
                  Next Check
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* Filters & Formal vs. Native Toggle */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Formal vs. Native Display
              </p>
              <div
                role="group"
                aria-label="Formal versus native display mode"
                className="inline-flex flex-wrap gap-1.5"
              >
                {(
                  [
                    { id: "compare", label: "Compare Both" },
                    { id: "native", label: "Native First" },
                    { id: "formal", label: "Formal Textbook" },
                  ] as const
                ).map((mode) => {
                  const active = viewMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => {
                        setViewMode(mode.id);
                        setFlippedCards({});
                      }}
                      aria-pressed={active}
                      className={cn(
                        "min-h-10 cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-surface text-ink-muted hover:text-ink",
                      )}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Region
              </p>
              <div
                role="group"
                aria-label="Filter slang by region"
                className="flex flex-wrap gap-1.5"
              >
                {(["ALL", "US", "UK", "Both"] as const).map((region) => {
                  const active = regionFilter === region;
                  return (
                    <button
                      key={region}
                      type="button"
                      onClick={() => setRegionFilter(region)}
                      aria-pressed={active}
                      className={cn(
                        "min-h-10 cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                        active
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border bg-surface text-ink-muted hover:text-ink",
                      )}
                    >
                      {region === "ALL" ? "All Regions" : region}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Register Safety
              </p>
              <div
                role="group"
                aria-label="Filter slang by register"
                className="flex flex-wrap gap-1.5"
              >
                {(
                  [
                    { id: "ALL", label: "All Registers" },
                    { id: "work_safe", label: "Safe at Work" },
                    { id: "casual_only", label: "Friends / Casual" },
                  ] as const
                ).map((reg) => {
                  const active = registerFilter === reg.id;
                  return (
                    <button
                      key={reg.id}
                      type="button"
                      onClick={() => setRegisterFilter(reg.id)}
                      aria-pressed={active}
                      className={cn(
                        "min-h-10 cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                        active
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border bg-surface text-ink-muted hover:text-ink",
                      )}
                    >
                      {reg.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Slang Units & Cards */}
      {filteredUnits.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-center text-sm text-ink-muted">
            No slang expressions matched these region/register filters.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {filteredUnits.map((unit) => (
            <Card key={unit.id}>
              <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="primary" className="gap-1 font-mono">
                      <Sparkles className="size-3" aria-hidden="true" />
                      {unit.cefrLevel} · SL.{unit.orderIndex}
                    </Badge>
                    {unit.status === "completed" ? (
                      <Badge variant="success">Completed</Badge>
                    ) : null}
                  </div>
                  <CardTitle>
                    <EnText>{unit.title}</EnText>
                  </CardTitle>
                  <ArText
                    as="p"
                    className="text-sm leading-relaxed text-ink-muted"
                  >
                    {unit.descriptionAr}
                  </ArText>
                </div>

                <Link
                  href={`/learn/${encodeURIComponent(unit.id)}`}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border-strong bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
                >
                  <span>Full Lesson &amp; Quiz</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </CardHeader>

              <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {unit.vocab.map((item) => {
                  const key = item.term.toLowerCase();
                  const cardFlipKey = `${unit.id}-${key}`;
                  const isFlipped = Boolean(flippedCards[cardFlipKey]);
                  const contrast = parseFormalContrast(item.formalContrastEn);
                  const isSaving = Boolean(savingTerms[key]);
                  const isSaved = Boolean(savedTerms[key]);

                  const showFormal =
                    viewMode === "compare" ||
                    (viewMode === "formal" && !isFlipped) ||
                    (viewMode === "native" && isFlipped);
                  const showNative =
                    viewMode === "compare" ||
                    (viewMode === "native" && !isFlipped) ||
                    (viewMode === "formal" && isFlipped);

                  return (
                    <div
                      key={cardFlipKey}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-surface-muted/40 p-4"
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <EnText className="font-display text-base font-bold text-ink">
                              {item.term}
                            </EnText>
                            <EnText className="block font-mono text-xs text-primary">
                              {item.ipa}
                            </EnText>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge
                              variant="outline"
                              className="font-mono text-[11px]"
                            >
                              {item.region ?? "Both"}
                            </Badge>
                            <RegisterBadge register={item.register} />
                          </div>
                        </div>

                        {/* US & UK Audio Buttons */}
                        <div className="flex flex-wrap items-center gap-2">
                          <AudioButton
                            text={item.term}
                            accent="US"
                            label="US"
                            size="sm"
                          />
                          <AudioButton
                            text={item.term}
                            accent="UK"
                            label="UK"
                            size="sm"
                            variant="outline"
                          />
                          {viewMode !== "compare" && contrast.formal ? (
                            <button
                              type="button"
                              onClick={() =>
                                setFlippedCards((prev) => ({
                                  ...prev,
                                  [cardFlipKey]: !prev[cardFlipKey],
                                }))
                              }
                              className="ml-auto inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:text-ink"
                            >
                              <Eye className="size-3" aria-hidden="true" />
                              {showNative ? "Show Formal" : "Show Native"}
                            </button>
                          ) : null}
                        </div>

                        {/* Formal vs Native Comparison */}
                        {contrast.formal || contrast.native ? (
                          <div className="space-y-1.5 rounded-xl border border-border bg-surface p-3 text-xs">
                            {showFormal && contrast.formal ? (
                              <div className="text-ink-muted">
                                <span className="font-semibold uppercase tracking-wide text-[10px]">
                                  Textbook:{" "}
                                </span>
                                <EnText>{contrast.formal}</EnText>
                              </div>
                            ) : null}
                            {showNative && contrast.native ? (
                              <div className="text-ink">
                                <span className="font-semibold uppercase tracking-wide text-[10px] text-primary">
                                  Native:{" "}
                                </span>
                                <EnText className="font-medium">
                                  {contrast.native}
                                </EnText>
                              </div>
                            ) : null}
                          </div>
                        ) : null}

                        {/* Natural Egyptian Arabic equivalent */}
                        <div className="rounded-xl border border-primary/15 bg-primary-soft/35 px-3 py-2">
                          <ArText
                            as="p"
                            className="text-xs font-semibold text-ink"
                          >
                            {item.meaningAr}
                          </ArText>
                        </div>

                        {/* Interactive example */}
                        <div className="space-y-1.5 rounded-xl border border-border bg-canvas/70 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-ink-muted">
                              In Context
                            </span>
                            <AudioButton
                              text={item.exampleEn}
                              accent={item.region === "UK" ? "UK" : "US"}
                              label="Listen"
                              size="sm"
                              variant="ghost"
                            />
                          </div>
                          <InteractiveText
                            text={item.exampleEn}
                            sourceType="slang_hub"
                            className="text-xs leading-relaxed"
                          />
                          <ArText as="p" className="text-[11px] text-ink-muted">
                            {item.exampleAr}
                          </ArText>
                        </div>
                      </div>

                      <Button
                        variant={isSaved ? "soft" : "primary"}
                        size="sm"
                        disabled={isSaving}
                        onClick={() => handleSaveSlang(unit, item)}
                        className="w-full"
                      >
                        {isSaving ? (
                          <Loader2
                            className="size-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        ) : isSaved ? (
                          <>
                            <BookmarkCheck
                              className="size-3.5"
                              aria-hidden="true"
                            />
                            Saved to FSRS
                          </>
                        ) : (
                          <>
                            <BookmarkPlus
                              className="size-3.5"
                              aria-hidden="true"
                            />
                            Save to FSRS
                          </>
                        )}
                      </Button>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
