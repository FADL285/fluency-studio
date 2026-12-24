"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  BookmarkCheck,
  BookmarkPlus,
  BookOpenText,
  CheckCircle2,
  Clock3,
  ExternalLink,
  Loader2,
  PlayCircle,
  RefreshCw,
  Sparkles,
  Volume2,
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
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type {
  CurriculumUnitDto,
  CurriculumVocabSeed,
  ExpressionKind,
  LearningTrackId,
} from "@/lib/curriculum/types";
import type { CaptureResponse, VocabType } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

export interface UnitDetailProps {
  unitId: string;
}

const TRACK_META: Record<
  LearningTrackId,
  { label: string; backHref: string; backLabel: string }
> = {
  general: {
    label: "A1 → C2 Path",
    backHref: "/learn?tab=path",
    backLabel: "Back to A1 → C2 Path",
  },
  business_tech: {
    label: "Business Tech (SWE)",
    backHref: "/learn?tab=business-tech",
    backLabel: "Back to Business Tech",
  },
  slang: {
    label: "Native Slang (US/UK)",
    backHref: "/learn?tab=slang",
    backLabel: "Back to Native Slang",
  },
  expressions: {
    label: "Idioms & Pairs",
    backHref: "/learn?tab=expressions",
    backLabel: "Back to Idioms & Pairs",
  },
};

/** The saved word type for each kind; a binomial's meaning is often literal, so it is a phrase. */
const EXPRESSION_VOCAB_TYPE: Record<ExpressionKind, VocabType> = {
  idiom: "idiom",
  binomial: "phrase",
};

export function UnitDetail({ unitId }: UnitDetailProps) {
  const [unit, setUnit] = React.useState<CurriculumUnitDto | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadToken, setReloadToken] = React.useState(0);

  // Flashcard save state keyed by vocab term
  const [savingTerms, setSavingTerms] = React.useState<Record<string, boolean>>(
    {},
  );
  const [savedTerms, setSavedTerms] = React.useState<Record<string, boolean>>(
    {},
  );

  // End-of-unit mastery quiz state
  const [selectedAnswers, setSelectedAnswers] = React.useState<
    Record<string, number>
  >({});
  const [quizSubmitted, setQuizSubmitted] = React.useState(false);
  const [quizSubmitting, setQuizSubmitting] = React.useState(false);
  const [quizFeedbackAr, setQuizFeedbackAr] = React.useState<string | null>(
    null,
  );

  React.useEffect(() => {
    const controller = new AbortController();

    async function loadUnit() {
      try {
        const response = await fetch(
          `/api/curriculum/${encodeURIComponent(unitId)}`,
          { signal: controller.signal },
        );
        const body = (await response.json().catch(() => null)) as
          | { unit?: CurriculumUnitDto; error?: string }
          | null;

        if (!response.ok || !body?.unit) {
          setError(body?.error ?? "Could not load this curriculum unit.");
          setIsLoading(false);
          return;
        }

        setUnit(body.unit);
        setError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setError("Network error while loading this unit.");
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    void loadUnit();
    return () => controller.abort();
  }, [unitId, reloadToken]);

  const handleSaveVocab = async (vocabItem: CurriculumVocabSeed) => {
    if (!unit) return;
    const key = vocabItem.term.toLowerCase();
    setSavingTerms((prev) => ({ ...prev, [key]: true }));

    try {
      const contextTag =
        unit.track === "business_tech"
          ? "tech"
          : unit.track === "slang"
            ? "slang"
            : "everyday";

      const response = await fetch("/api/vocab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          term: vocabItem.term,
          type: unit.expressionKind
            ? EXPRESSION_VOCAB_TYPE[unit.expressionKind]
            : undefined,
          ipa: vocabItem.ipa,
          primaryMeaningAr: vocabItem.meaningAr,
          register: vocabItem.register ?? "work_safe",
          region: vocabItem.region ?? "Both",
          nuanceAr: vocabItem.formalContrastEn
            ? `المقارنة: ${vocabItem.formalContrastEn}`
            : vocabItem.whenAr,
          cefrLevel: unit.cefrLevel,
          sourceType: "curriculum",
          contextSentence: vocabItem.exampleEn,
          examples: [
            {
              sentenceEn: vocabItem.exampleEn,
              meaningAr: vocabItem.exampleAr,
              contextTag,
            },
          ],
          tags: [
            unit.expressionKind ?? unit.track,
            unit.cefrLevel.toLowerCase(),
            unit.slug,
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
            "Could not save to flashcards.",
        );
        return;
      }

      setSavedTerms((prev) => ({ ...prev, [key]: true }));
      toast.success(body.toastMessage);
    } catch {
      toast.error("Network error while saving flashcard.");
    } finally {
      setSavingTerms((prev) => ({ ...prev, [key]: false }));
    }
  };

  const handleSubmitMasteryQuiz = async () => {
    if (!unit || unit.quiz.length === 0) return;

    const unansweredCount = unit.quiz.filter(
      (q) => selectedAnswers[q.id] === undefined,
    ).length;
    if (unansweredCount > 0) {
      toast.error(
        `Answer all ${unit.quiz.length} questions before submitting your mastery check.`,
      );
      return;
    }

    const correctCount = unit.quiz.reduce((acc, q) => {
      return selectedAnswers[q.id] === q.correctIndex ? acc + 1 : acc;
    }, 0);
    const score = Math.round((correctCount / unit.quiz.length) * 100);

    setQuizSubmitting(true);
    try {
      const response = await fetch(
        `/api/curriculum/${encodeURIComponent(unit.id)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            answers: selectedAnswers,
          }),
        },
      );

      const body = (await response.json().catch(() => null)) as
        | { unit?: CurriculumUnitDto; messageAr?: string; error?: string }
        | null;

      if (!response.ok || !body?.unit) {
        toast.error(body?.error ?? "Could not save quiz progress.");
        return;
      }

      const finalScore = body.unit.quizScore ?? score;
      setUnit(body.unit);
      setQuizSubmitted(true);
      setQuizFeedbackAr(body.messageAr ?? null);

      if (body.unit.status === "completed") {
        toast.success(`Unit completed! Mastery score: ${finalScore}%`);
      } else {
        toast.info(
          `Score: ${finalScore}%. Score 60%+ to mark this unit completed.`,
        );
      }
    } catch {
      toast.error("Network error while saving mastery progress.");
    } finally {
      setQuizSubmitting(false);
    }
  };

  const handleMarkInProgress = async () => {
    if (!unit) return;
    setQuizSubmitting(true);
    try {
      const response = await fetch(
        `/api/curriculum/${encodeURIComponent(unit.id)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "in_progress",
            percentComplete: 50,
          }),
        },
      );
      const body = (await response.json().catch(() => null)) as
        | { unit?: CurriculumUnitDto; messageAr?: string; error?: string }
        | null;

      if (!response.ok || !body?.unit) {
        toast.error(body?.error ?? "Could not update unit status.");
        return;
      }

      setUnit(body.unit);
      toast.success("Unit marked as in progress.");
    } catch {
      toast.error("Network error while updating unit status.");
    } finally {
      setQuizSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="mx-auto flex min-h-[320px] max-w-4xl flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-surface p-8 text-center">
        <Loader2
          className="size-6 animate-spin text-primary"
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-ink">Loading unit lesson...</p>
      </div>
    );
  }

  if (error || !unit) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Link
          href="/learn?tab=path"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to Learn Hub
        </Link>
        <Card>
          <CardContent className="flex flex-col items-start gap-3 p-6">
            <p className="text-sm font-medium text-danger">
              {error ?? "Curriculum unit not found."}
            </p>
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
      </div>
    );
  }

  const trackMeta = TRACK_META[unit.track];
  const isCompleted = unit.status === "completed";
  const isInProgress = unit.status === "in_progress";

  const quizCorrectCount = unit.quiz.reduce((acc, q) => {
    return selectedAnswers[q.id] === q.correctIndex ? acc + 1 : acc;
  }, 0);
  const currentQuizPercent =
    unit.quiz.length > 0
      ? Math.round((quizCorrectCount / unit.quiz.length) * 100)
      : 0;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={trackMeta.backHref}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {trackMeta.backLabel}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {!isCompleted ? (
            isInProgress && unit.quiz.length > 0 ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  document
                    .getElementById("mastery-quiz")
                    ?.scrollIntoView({ behavior: "smooth" })
                }
              >
                Take Mastery Quiz (60%+)
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled={quizSubmitting}
                onClick={handleMarkInProgress}
              >
                Mark In Progress
              </Button>
            )
          ) : null}
        </div>
      </div>

      {/* Unit Header */}
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="primary">{trackMeta.label}</Badge>
            <Badge variant="mono">
              {unit.cefrLevel} · Unit #{unit.orderIndex}
            </Badge>
            {isCompleted ? (
              <Badge variant="success" className="gap-1">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                Completed
                {typeof unit.quizScore === "number"
                  ? ` · ${unit.quizScore}%`
                  : ""}
              </Badge>
            ) : isInProgress ? (
              <Badge variant="accent" className="gap-1">
                <Clock3 className="size-3.5" aria-hidden="true" />
                In Progress
              </Badge>
            ) : (
              <Badge variant="outline">Not Started</Badge>
            )}
          </div>

          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            <EnText>{unit.title}</EnText>
          </h1>

          <ArText as="p" className="text-base leading-relaxed text-ink-muted">
            {unit.descriptionAr}
          </ArText>

          {unit.sourceReferences.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-medium text-ink-muted">
                Sources:
              </span>
              {unit.sourceReferences.map((ref) => (
                <a
                  key={ref.url}
                  href={ref.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-9 items-center gap-1 rounded-full border border-border bg-surface-muted px-3 py-1 text-xs font-medium text-ink transition-colors hover:border-primary/40 hover:text-primary"
                >
                  <span>{ref.label}</span>
                  <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              ))}
            </div>
          ) : null}
        </CardHeader>
      </Card>

      {/* Grammar Explanation + Common Arabic-Speaker Mistakes */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
              <BookOpenText className="size-4" aria-hidden="true" />
              <span>Egyptian Arabic Grammar Guide</span>
            </div>
            <CardTitle className="text-lg">
              <EnText>{unit.grammarFocus}</EnText>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <ArText as="p" className="text-[15px] leading-[1.85] text-ink">
              {unit.grammarExplanationAr}
            </ArText>

            <div className="rounded-xl border border-primary/20 bg-primary-soft/50 p-3.5">
              <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-primary">
                <Volume2 className="size-4" aria-hidden="true" />
                <span>IPA &amp; Pronunciation Focus</span>
              </div>
              <EnText as="p" className="font-mono text-sm text-ink">
                {unit.ipaFocus}
              </EnText>
            </div>
          </CardContent>
        </Card>

        <Card className="border-danger/25 bg-danger-soft/35">
          <CardHeader>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-danger">
              <AlertTriangle className="size-4" aria-hidden="true" />
              <span>Common Arabic-Speaker Traps</span>
            </div>
            <CardTitle className="text-base">
              <ArText>أخطاء شائعة خلي بالك منها</ArText>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ArText as="p" className="text-sm leading-[1.8] text-ink">
              {unit.commonMistakesAr}
            </ArText>
          </CardContent>
        </Card>
      </div>

      {/* Embedded Privacy-Enhanced YouTube Lesson */}
      {unit.youtubeVideoId ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
              <PlayCircle className="size-4" aria-hidden="true" />
              <span>Video Lesson</span>
            </div>
            <CardTitle>Watch &amp; Listen in Context</CardTitle>
            <CardDescription>
              Privacy-enhanced YouTube player (`youtube-nocookie.com`).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="aspect-video overflow-hidden rounded-2xl border border-border bg-canvas">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(unit.youtubeVideoId)}`}
                title={`${unit.title} — Video Explanation`}
                loading="lazy"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Unit Vocabulary Cards with 1-Tap FSRS Save */}
      <section aria-labelledby="unit-vocab-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="unit-vocab-heading"
              className="font-display text-xl font-bold text-ink"
            >
              Core Expressions &amp; Vocabulary
            </h2>
            <p className="text-xs text-ink-muted">
              Tap any English word in examples for instant Egyptian Arabic lookup,
              or save cards straight to your FSRS deck.
            </p>
          </div>
          <Badge variant="mono">{unit.vocab.length} items</Badge>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {unit.vocab.map((vocabItem) => {
            const key = vocabItem.term.toLowerCase();
            const isSaving = Boolean(savingTerms[key]);
            const isSaved = Boolean(savedTerms[key]);

            return (
              <Card key={vocabItem.term} className="flex flex-col justify-between">
                <CardHeader className="space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <CardTitle className="text-lg">
                        <EnText>{vocabItem.term}</EnText>
                      </CardTitle>
                      <EnText className="block font-mono text-xs text-primary">
                        {vocabItem.ipa}
                      </EnText>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {vocabItem.region ? (
                        <Badge variant="outline" className="font-mono text-[11px]">
                          {vocabItem.region}
                        </Badge>
                      ) : null}
                      {vocabItem.register ? (
                        <Badge
                          variant={
                            vocabItem.register === "casual_only"
                              ? "danger"
                              : vocabItem.register === "formal"
                                ? "accent"
                                : "primary"
                          }
                          className="text-[11px]"
                        >
                          {vocabItem.register === "casual_only"
                            ? "Friends / Casual"
                            : vocabItem.register === "formal"
                              ? "Formal"
                              : "Safe at Work"}
                        </Badge>
                      ) : null}
                    </div>
                  </div>

                  <ArText
                    as="p"
                    className="text-sm font-semibold text-ink"
                  >
                    {vocabItem.meaningAr}
                  </ArText>

                  {vocabItem.whenAr ? (
                    <ArText
                      as="p"
                      className="text-xs leading-relaxed text-ink-muted"
                    >
                      {vocabItem.whenAr}
                    </ArText>
                  ) : null}

                  {vocabItem.formalContrastEn ? (
                    <div className="rounded-xl border border-border bg-surface-muted/60 px-3 py-2 text-xs text-ink-muted">
                      <EnText>{vocabItem.formalContrastEn}</EnText>
                    </div>
                  ) : null}
                </CardHeader>

                <CardContent className="space-y-3">
                  <div className="rounded-xl border border-border bg-canvas/70 p-3 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <AudioButton
                        text={vocabItem.term}
                        accent="US"
                        label="US"
                        size="sm"
                      />
                      <AudioButton
                        text={vocabItem.term}
                        accent="UK"
                        label="UK"
                        size="sm"
                        variant="outline"
                      />
                      <AudioButton
                        text={vocabItem.exampleEn}
                        accent="US"
                        label="Example"
                        size="sm"
                        variant="ghost"
                      />
                    </div>

                    <InteractiveText
                      text={vocabItem.exampleEn}
                      sourceType="curriculum_unit"
                      className="text-sm leading-relaxed"
                    />

                    <ArText as="p" className="text-xs text-ink-muted">
                      {vocabItem.exampleAr}
                    </ArText>
                  </div>

                  {vocabItem.dictionaryUrl ? (
                    <a
                      href={vocabItem.dictionaryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${vocabItem.term} in the Cambridge Dictionary`}
                      className="inline-flex min-h-11 items-center gap-1 text-xs font-medium text-ink-muted hover:text-primary"
                    >
                      Cambridge Dictionary
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  ) : null}
                </CardContent>

                <CardFooter>
                  <Button
                    variant={isSaved ? "soft" : "primary"}
                    size="md"
                    disabled={isSaving}
                    onClick={() => handleSaveVocab(vocabItem)}
                    className="w-full"
                  >
                    {isSaving ? (
                      <>
                        <Loader2
                          className="size-4 animate-spin"
                          aria-hidden="true"
                        />
                        Saving...
                      </>
                    ) : isSaved ? (
                      <>
                        <BookmarkCheck className="size-4" aria-hidden="true" />
                        Saved to Flashcards (Boosted)
                      </>
                    ) : (
                      <>
                        <BookmarkPlus className="size-4" aria-hidden="true" />
                        Save to Flashcards
                      </>
                    )}
                  </Button>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Unit Context Examples */}
      {unit.examples.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Real-World Usage Examples</CardTitle>
            <CardDescription>
              Highlight any phrase or tap a word for instant contextual breakdown.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {unit.examples.map((ex, idx) => (
              <div
                key={`${unit.id}-ex-${idx}`}
                className="rounded-xl border border-border bg-surface-muted/40 p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="outline" className="text-[11px] uppercase">
                    {ex.contextTag ?? "everyday"}
                  </Badge>
                  <AudioButton
                    text={ex.sentenceEn}
                    accent="US"
                    label="Listen"
                    size="sm"
                  />
                </div>
                <InteractiveText
                  text={ex.sentenceEn}
                  sourceType="curriculum_example"
                  className="text-[15px] leading-relaxed"
                />
                <ArText as="p" className="text-xs text-ink-muted">
                  {ex.meaningAr}
                </ArText>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* End-of-Unit Mastery Quiz */}
      {unit.quiz.length > 0 ? (
        <Card id="mastery-quiz" className="border-primary/25">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
                <Sparkles className="size-4" aria-hidden="true" />
                <span>End-of-Unit Mastery Quiz</span>
              </div>
              {quizSubmitted ? (
                <Badge
                  variant={currentQuizPercent >= 60 ? "success" : "accent"}
                  className="font-mono"
                >
                  Score: {quizCorrectCount}/{unit.quiz.length} (
                  {currentQuizPercent}%)
                </Badge>
              ) : null}
            </div>
            <CardTitle>Prove Mastery &amp; Complete This Unit</CardTitle>
            <CardDescription>
              Score 60% or higher to mark this lesson completed in your roadmap.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            {unit.quiz.map((question, qIndex) => {
              const chosen = selectedAnswers[question.id];
              const isCorrect = chosen === question.correctIndex;

              return (
                <div
                  key={question.id}
                  className="space-y-3 rounded-2xl border border-border bg-surface-muted/35 p-4"
                >
                  <p className="text-sm font-semibold text-ink">
                    <EnText>
                      {qIndex + 1}. {question.question}
                    </EnText>
                  </p>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {question.options.map((option, optIndex) => {
                      const isPicked = chosen === optIndex;
                      const isRightOption = optIndex === question.correctIndex;

                      return (
                        <button
                          key={`${question.id}-opt-${optIndex}`}
                          type="button"
                          onClick={() => {
                            if (quizSubmitted) return;
                            setSelectedAnswers((prev) => ({
                              ...prev,
                              [question.id]: optIndex,
                            }));
                          }}
                          aria-pressed={isPicked}
                          className={cn(
                            "flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium transition-colors",
                            !quizSubmitted &&
                              (isPicked
                                ? "border-primary bg-primary-soft text-primary"
                                : "border-border bg-surface text-ink hover:border-border-strong"),
                            quizSubmitted &&
                              isRightOption &&
                              "border-success bg-success-soft text-success",
                            quizSubmitted &&
                              isPicked &&
                              !isRightOption &&
                              "border-danger bg-danger-soft text-danger",
                            quizSubmitted &&
                              !isPicked &&
                              !isRightOption &&
                              "border-border bg-surface/60 text-ink-muted",
                          )}
                        >
                          <EnText>{option}</EnText>
                        </button>
                      );
                    })}
                  </div>

                  {quizSubmitted ? (
                    <div
                      className={cn(
                        "rounded-xl border p-3 text-xs",
                        isCorrect
                          ? "border-success/30 bg-success-soft/50 text-ink"
                          : "border-danger/30 bg-danger-soft/50 text-ink",
                      )}
                    >
                      <ArText as="p">{question.explanationAr}</ArText>
                    </div>
                  ) : null}
                </div>
              );
            })}

            {quizSubmitted && quizFeedbackAr ? (
              <div className="rounded-2xl border border-primary/30 bg-primary-soft/60 p-4">
                <ArText as="p" className="text-sm font-semibold text-ink">
                  {quizFeedbackAr}
                </ArText>
              </div>
            ) : null}
          </CardContent>

          <CardFooter className="flex flex-wrap justify-between gap-3">
            {quizSubmitted ? (
              <Button
                variant="outline"
                onClick={() => {
                  setQuizSubmitted(false);
                  setQuizFeedbackAr(null);
                  setSelectedAnswers({});
                }}
              >
                Retake Mastery Quiz
              </Button>
            ) : (
              <span className="text-xs text-ink-muted">
                {Object.keys(selectedAnswers).length}/{unit.quiz.length}{" "}
                answered
              </span>
            )}

            <Button
              variant="primary"
              disabled={quizSubmitting || quizSubmitted}
              onClick={handleSubmitMasteryQuiz}
            >
              {quizSubmitting ? (
                <>
                  <Loader2
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                  Saving Mastery...
                </>
              ) : quizSubmitted ? (
                <>
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                  Saved ({currentQuizPercent}%)
                </>
              ) : (
                "Submit Mastery Quiz"
              )}
            </Button>
          </CardFooter>
        </Card>
      ) : null}
    </div>
  );
}
