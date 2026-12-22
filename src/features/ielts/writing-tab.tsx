import { Clock, Loader2, Pause, Play, RotateCcw, Sparkles } from "lucide-react";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { IeltsShared } from "@/features/ielts/suite-types";
import { formatClock } from "@/features/ielts/suite-types";
import { AcademicPromptChart } from "@/features/ielts/charts";
import type { WritingStudio } from "@/features/ielts/use-writing-studio";

/** Tab 1: timed IELTS Writing Task 1/2 with AI grading. */
export function WritingTab({
  studio,
  shared,
}: {
  studio: WritingStudio;
  shared: IeltsShared;
}) {
  const {
    activeWritingPrompt,
    availableWritingPrompts,
    essayText,
    essayWords,
    gradingWriting,
    handleGradeWriting,
    handleTrackSwitch,
    handleWritingSectionChange,
    letterToneFilter,
    setEssayText,
    setLetterToneFilter,
    setSelectedPromptId,
    setWritingResult,
    setWritingTimerRunning,
    setWritingTimerSec,
    writingResult,
    writingSection,
    writingTimerRunning,
    writingTimerSec,
  } = studio;
  const { track } = shared;
  return (
    <>
        <Card>
          <CardHeader className="border-b border-border/75 bg-surface-muted/35">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={
                    writingSection === "writing_t1" ? "primary" : "outline"
                  }
                  onClick={() => handleWritingSectionChange("writing_t1")}
                >
                  Task 1 ({track === "general" ? "Letter" : "Data Report"})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={
                    writingSection === "writing_t2" ? "primary" : "outline"
                  }
                  onClick={() => handleWritingSectionChange("writing_t2")}
                >
                  Task 2 (Essay)
                </Button>
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3 py-1.5">
                <span
                  className={cn(
                    "text-xs font-semibold",
                    track === "general" ? "text-primary" : "text-ink-muted",
                  )}
                >
                  General Training
                </span>
                <Switch
                  aria-label="Toggle Academic IELTS track"
                  checked={track === "academic"}
                  onCheckedChange={handleTrackSwitch}
                />
                <span
                  className={cn(
                    "text-xs font-semibold",
                    track === "academic" ? "text-primary" : "text-ink-muted",
                  )}
                >
                  Academic
                </span>
              </div>
            </div>

            {track === "general" && writingSection === "writing_t1" ? (
              <div className="flex flex-wrap items-center gap-2 pt-2">
                {(
                  [
                    { id: "all", label: "All Letters" },
                    { id: "formal", label: "Formal" },
                    { id: "semi_formal", label: "Semi-formal" },
                    { id: "informal", label: "Informal" },
                  ] as const
                ).map((tone) => (
                  <button
                    key={tone.id}
                    type="button"
                    aria-pressed={letterToneFilter === tone.id}
                    onClick={() => setLetterToneFilter(tone.id)}
                    className={cn(
                      "min-h-9 cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      letterToneFilter === tone.id
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-border bg-surface text-ink-muted hover:text-ink",
                    )}
                  >
                    {tone.label}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2 pt-2">
              {availableWritingPrompts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedPromptId(p.id);
                    setWritingResult(null);
                  }}
                  className={cn(
                    "min-h-10 cursor-pointer rounded-xl border px-3 py-1.5 text-left text-xs font-medium transition-colors",
                    activeWritingPrompt?.id === p.id
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border bg-surface text-ink-muted hover:text-ink",
                  )}
                >
                  {p.title}
                </button>
              ))}
            </div>
          </CardHeader>

          {activeWritingPrompt ? (
            <CardContent className="space-y-5 pt-5">
              {/* Prompt + Optional Academic Chart */}
              <div className="space-y-3 rounded-2xl border border-border bg-surface-muted/35 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="outline">
                    Target: {activeWritingPrompt.minWords}+ words ·{" "}
                    {activeWritingPrompt.recommendedMinutes} min
                  </Badge>
                  {activeWritingPrompt.letterTone ? (
                    <Badge variant="accent">
                      {activeWritingPrompt.letterTone.replace("_", "-")}
                    </Badge>
                  ) : null}
                </div>

                <InteractiveText
                  text={activeWritingPrompt.prompt}
                  sourceType="ielts_writing_prompt"
                  className="text-sm sm:text-base"
                />

                {activeWritingPrompt.chartData ? (
                  <AcademicPromptChart
                    title={activeWritingPrompt.chartTitle || "Visual Data"}
                    unit={activeWritingPrompt.chartUnit || "%"}
                    data={activeWritingPrompt.chartData}
                  />
                ) : null}

                <div className="rounded-xl border border-primary/20 bg-primary-soft/50 px-3.5 py-2.5">
                  <ArText as="p" className="text-xs text-ink">
                    {activeWritingPrompt.guidanceAr}
                  </ArText>
                </div>
              </div>

              {/* Timed Editor Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      essayWords >= activeWritingPrompt.minWords
                        ? "success"
                        : "accent"
                    }
                    className="font-mono"
                  >
                    {essayWords} / {activeWritingPrompt.minWords}+ words
                  </Badge>
                  <Badge variant="mono" className="gap-1.5">
                    <Clock className="size-3" aria-hidden="true" />
                    {formatClock(writingTimerSec)}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setWritingTimerRunning((prev) => !prev)
                    }
                    className="gap-1.5"
                  >
                    {writingTimerRunning ? (
                      <>
                        <Pause className="size-3.5" aria-hidden="true" />
                        Pause
                      </>
                    ) : (
                      <>
                        <Play className="size-3.5" aria-hidden="true" />
                        Start Timer
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setWritingTimerRunning(false);
                      setWritingTimerSec(
                        activeWritingPrompt.recommendedMinutes * 60,
                      );
                    }}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    Reset
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setEssayText(activeWritingPrompt.sampleDraft)
                    }
                  >
                    Load Sample Draft
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="ielts-writing-editor"
                  className="text-sm font-medium text-ink"
                >
                  Your {writingSection === "writing_t1" ? "Task 1" : "Task 2"}{" "}
                  Response
                </label>
                <Textarea
                  id="ielts-writing-editor"
                  value={essayText}
                  onChange={(e) => setEssayText(e.target.value)}
                  placeholder="Write your IELTS response here. Aim for clear paragraphs, accurate tenses, and natural collocations..."
                  className="min-h-60 font-sans text-sm sm:text-base"
                />
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={() => void handleGradeWriting()}
                  disabled={gradingWriting}
                  className="gap-2"
                >
                  {gradingWriting ? (
                    <>
                      <Loader2
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                      Grading against IELTS criteria…
                    </>
                  ) : (
                    <>
                      <Sparkles className="size-4" aria-hidden="true" />
                      Grade Against 4 Criteria
                    </>
                  )}
                </Button>
              </div>
            </CardContent>
          ) : null}
        </Card>

        {/* Writing Grading Result */}
        {writingResult ? (
          <Card className="border-primary/30">
            <CardHeader className="border-b border-border/80 bg-primary-soft/35">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <Badge variant="primary">Official IELTS Estimate</Badge>
                  <CardTitle className="mt-1 text-2xl">
                    Overall Band {writingResult.overallBand.toFixed(1)}
                  </CardTitle>
                </div>
                <Badge variant="mono" className="text-base px-4 py-1.5">
                  {writingResult.overallBand.toFixed(1)} / 9.0
                </Badge>
              </div>
            </CardHeader>

            <CardContent className="space-y-6 pt-5">
              {/* 4 Criteria Breakdown */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {(
                  [
                    {
                      label: "Task Achievement / Response",
                      score: writingResult.criteria.taskResponse,
                    },
                    {
                      label: "Coherence & Cohesion",
                      score: writingResult.criteria.coherenceCohesion,
                    },
                    {
                      label: "Lexical Resource",
                      score: writingResult.criteria.lexicalResource,
                    },
                    {
                      label: "Grammar Range & Accuracy",
                      score: writingResult.criteria.grammaticalRangeAccuracy,
                    },
                  ] as const
                ).map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-border bg-surface-muted/45 p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink-muted">
                        {item.label}
                      </span>
                      <span className="font-mono text-sm font-bold text-primary">
                        {item.score.toFixed(1)}
                      </span>
                    </div>
                    <Progress
                      value={item.score}
                      max={9}
                      label={item.label}
                    />
                  </div>
                ))}
              </div>

              {/* Coaching Feedback in Egyptian Arabic */}
              <div className="rounded-2xl border border-border bg-surface-muted/40 p-4">
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
                  Egyptian Arabic Examiner Feedback
                </p>
                <ArText as="p" className="text-sm leading-relaxed text-ink">
                  {writingResult.feedbackAr}
                </ArText>
              </div>

              {/* Line-by-Line Fixes */}
              {writingResult.lineByLineFixes.length > 0 ? (
                <div className="space-y-2.5">
                  <h3 className="font-display text-base font-semibold text-ink">
                    Line-by-Line Upgrades
                  </h3>
                  <div className="grid gap-3">
                    {writingResult.lineByLineFixes.map((fix, idx) => (
                      <div
                        key={`${fix.original}-${idx}`}
                        className="rounded-xl border border-border bg-surface p-3.5 space-y-2"
                      >
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="rounded-lg bg-danger-soft/55 px-3 py-2 text-xs">
                            <span className="font-semibold text-danger">
                              Original:
                            </span>{" "}
                            <EnText className="text-ink">
                              {fix.original}
                            </EnText>
                          </div>
                          <div className="rounded-lg bg-success-soft/65 px-3 py-2 text-xs">
                            <span className="font-semibold text-success">
                              Band 8+ Fix:
                            </span>{" "}
                            <EnText className="font-medium text-ink">
                              {fix.improved}
                            </EnText>
                          </div>
                        </div>
                        <ArText
                          as="p"
                          className="text-xs text-ink-muted"
                        >
                          {fix.reasonAr}
                        </ArText>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Band 8.5 Personalized Rewrite */}
              <div className="space-y-3 rounded-2xl border border-primary/25 bg-gradient-to-br from-surface to-primary-soft/40 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Badge variant="primary">Band 8.5 Rewrite</Badge>
                    <p className="mt-1 text-xs text-ink-muted">
                      Tap any word or highlight a phrase to save C1/C2
                      expressions to your FSRS deck.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <AudioButton
                      text={writingResult.band85Rewrite}
                      accent="US"
                      label="Listen US"
                      size="sm"
                    />
                    <AudioButton
                      text={writingResult.band85Rewrite}
                      accent="UK"
                      label="UK"
                      size="sm"
                      variant="outline"
                    />
                  </div>
                </div>
                <InteractiveText
                  text={writingResult.band85Rewrite}
                  sourceType="ielts_band85_rewrite"
                  className="text-sm sm:text-base"
                />
              </div>
            </CardContent>
          </Card>
        ) : null}
    </>
  );
}
