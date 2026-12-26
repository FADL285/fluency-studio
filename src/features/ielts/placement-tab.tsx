import {
  ArrowRight,
  Award,
  BarChart3,
  CalendarClock,
  Clock,
  FileUp,
  Link2,
  Loader2,
  Sparkles,
} from "lucide-react";
import { AudioButton } from "@/components/interactive-text/audio-button";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { IeltsShared } from "@/features/ielts/suite-types";
import { formatClock } from "@/features/ielts/suite-types";
import { BenchmarkTimelineChart } from "@/features/ielts/charts";
import type { Placement } from "@/features/ielts/use-placement";

/** Tab 3: monthly EF SET benchmark, placement exam and certificate import. */
export function PlacementTab({
  studio,
  shared,
}: {
  studio: Placement;
  shared: IeltsShared;
}) {
  const {
    activeExamSet,
    examAnswers,
    examOutcome,
    examTimerSec,
    examWritingSample,
    handleFileChange,
    handleImportExternal,
    handleStartExam,
    handleSubmitExam,
    importFileName,
    importNoteAr,
    importNotes,
    importUrl,
    importingResult,
    setActiveExamSet,
    setExamAnswers,
    setExamWritingSample,
    setImportNotes,
    setImportUrl,
    submittingExam,
  } = studio;
  const { benchmarks, benchmarksData, dueInfo } = shared;
  return (
    <>
        {/* Monthly Due Status Banner */}
        {dueInfo ? (
          <Card
            className={cn(
              dueInfo.isDue
                ? "border-accent/40 bg-accent-soft/45"
                : "border-success/35 bg-success-soft/35",
            )}
          >
            <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="flex items-center gap-3">
                <span
                  className={cn(
                    "inline-flex size-10 shrink-0 items-center justify-center rounded-xl",
                    dueInfo.isDue
                      ? "bg-accent text-white"
                      : "bg-success text-white",
                  )}
                >
                  <CalendarClock className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-ink">
                    {dueInfo.isDue
                      ? `Monthly EF SET Benchmark Due${dueInfo.daysSinceLast !== null ? ` (${dueInfo.daysSinceLast} days since last test)` : ""}`
                      : `Benchmark up to date (${dueInfo.daysSinceLast ?? 0} days ago)`}
                  </p>
                  <ArText as="p" className="text-xs text-ink-muted">
                    {dueInfo.isDue
                      ? "عدّى أكتر من 30 يوم على آخر قياس! خُد Quick Check 15 دقيقة أو استورد شهادة EF SET جديدة عشان نحدث مستواك."
                      : "تقييمك الشهري متحدث! كمل تدريب وارجع قيس تاني الشهر الجاي."}
                  </ArText>
                </div>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* Built-in Exam Modes */}
        {!activeExamSet ? (
          <div className="grid gap-4 md:grid-cols-3">
            {(benchmarksData?.questionSets ?? []).map((set) => (
              <Card key={set.mode} interactive className="flex flex-col justify-between">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="mono">{set.durationMinutes} min</Badge>
                    <Badge variant="outline">
                      {set.questions.length} items
                    </Badge>
                  </div>
                  <CardTitle className="mt-1 text-base">
                    {set.title}
                  </CardTitle>
                  <CardDescription>
                    <ArText as="span" className="block text-xs">
                      {set.subtitleAr}
                    </ArText>
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-0">
                  <Button
                    type="button"
                    onClick={() => handleStartExam(set)}
                    className="w-full justify-between"
                  >
                    <span>Start Exam</span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          /* Active Exam Runner */
          <Card className="border-primary/35">
            <CardHeader className="border-b border-border/80 bg-primary-soft/30">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <Badge variant="primary">Active Assessment</Badge>
                  <CardTitle className="mt-1 text-xl">
                    {activeExamSet.title}
                  </CardTitle>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="mono" className="gap-1.5">
                    <Clock className="size-3.5" aria-hidden="true" />
                    {formatClock(examTimerSec)}
                  </Badge>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setActiveExamSet(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-6 pt-5">
              {activeExamSet.questions.map((q, idx) => (
                <div
                  key={q.id}
                  className="rounded-xl border border-border bg-surface p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-primary">
                      Q{idx + 1} · {q.skill.toUpperCase()}
                    </span>
                    <Badge variant="outline">{q.cefrBand}</Badge>
                  </div>

                  {q.passageOrAudio ? (
                    q.skill === "listening" ? (
                      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-muted/45 px-3.5 py-2.5">
                        <AudioButton
                          text={q.passageOrAudio}
                          accent="US"
                          label="Play Listening Prompt"
                          size="sm"
                        />
                        <span className="text-xs text-ink-muted">
                          Listen carefully, then choose the best answer.
                        </span>
                      </div>
                    ) : (
                      <blockquote className="rounded-xl border-l-2 border-primary bg-surface-muted/40 px-3.5 py-2.5 text-sm leading-relaxed text-ink">
                        {q.passageOrAudio}
                      </blockquote>
                    )
                  ) : null}

                  <p className="text-sm font-medium text-ink">{q.prompt}</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {q.options.map((opt, optIdx) => {
                      const selected = examAnswers[q.id] === optIdx;
                      return (
                        <button
                          key={opt}
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            setExamAnswers((prev) => ({
                              ...prev,
                              [q.id]: optIdx,
                            }))
                          }
                          className={cn(
                            "min-h-11 cursor-pointer rounded-xl border px-3.5 py-2 text-left text-xs font-medium transition-colors",
                            selected
                              ? "border-primary bg-primary-soft text-primary"
                              : "border-border bg-surface-muted/40 text-ink hover:border-border-strong",
                          )}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              {activeExamSet.includesWritingSample &&
              activeExamSet.writingPrompt ? (
                <div className="space-y-2 rounded-xl border border-border bg-surface-muted/35 p-4">
                  <label
                    htmlFor="benchmark-writing-sample"
                    className="text-sm font-semibold text-ink"
                  >
                    Optional Writing Sample (Boosts Accuracy)
                  </label>
                  <p className="text-xs text-ink-muted">
                    {activeExamSet.writingPrompt}
                  </p>
                  <Textarea
                    id="benchmark-writing-sample"
                    value={examWritingSample}
                    onChange={(e) => setExamWritingSample(e.target.value)}
                    placeholder="Write 2–4 natural sentences here..."
                    className="min-h-24"
                  />
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-ink-muted">
                  Answered {Object.keys(examAnswers).length} of{" "}
                  {activeExamSet.questions.length}
                </span>
                <Button
                  type="button"
                  onClick={() => void handleSubmitExam()}
                  disabled={submittingExam || Object.keys(examAnswers).length === 0}
                  className="gap-2"
                >
                  {submittingExam ? (
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Award className="size-4" aria-hidden="true" />
                  )}
                  Submit &amp; Compute EF SET Score
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Latest Exam Result Card */}
        {examOutcome ? (
          <Card className="border-success/35 bg-success-soft/25">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-xl">
                  {examOutcome.benchmark.title} Complete!
                </CardTitle>
                <Badge variant="primary" className="font-mono text-sm">
                  {examOutcome.benchmark.overallScore100}/100 ·{" "}
                  {examOutcome.mapping.cefrLevel} · IELTS{" "}
                  {examOutcome.mapping.ieltsBandEquiv.toFixed(1)}
                </Badge>
              </div>
              <CardDescription>
                {examOutcome.mapping.description} (
                {examOutcome.breakdown.correctCount}/
                {examOutcome.breakdown.totalQuestions} correct)
              </CardDescription>
            </CardHeader>
            {examOutcome.breakdown.weakAreas.length > 0 ? (
              <CardContent className="pt-0">
                <p className="mb-1.5 text-xs font-semibold text-ink">
                  Topics to reinforce next:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {examOutcome.breakdown.weakAreas.map((area) => (
                    <Badge key={area} variant="accent">
                      {area}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            ) : null}
          </Card>
        ) : null}

        {/* Progress Timeline Chart + External Result Importer */}
        <div className="grid gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <BarChart3 className="size-4 text-primary" aria-hidden="true" />
                Progress Timeline (Internal + External)
              </CardTitle>
              <CardDescription>
                Click or focus any checkpoint to inspect score, CEFR tier,
                and IELTS equivalent.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <BenchmarkTimelineChart benchmarks={benchmarks} />
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <FileUp className="size-4 text-primary" aria-hidden="true" />
                External Result Importer
              </CardTitle>
              <CardDescription>
                Paste an EF SET certificate URL or upload a screenshot / PDF
                from any English test.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleImportExternal}
                className="flex flex-col gap-3.5"
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="efset-cert-url"
                    className="flex items-center gap-1.5 text-xs font-semibold text-ink"
                  >
                    <Link2 className="size-3.5 text-ink-muted" aria-hidden="true" />
                    EF SET Certificate URL
                  </label>
                  <Input
                    id="efset-cert-url"
                    type="url"
                    value={importUrl}
                    onChange={(e) => setImportUrl(e.target.value)}
                    placeholder="https://cert.efset.org/your-certificate"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="efset-cert-file"
                    className="text-xs font-semibold text-ink"
                  >
                    Or Upload Screenshot / PDF (Gemini Vision OCR)
                  </label>
                  <input
                    id="efset-cert-file"
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={handleFileChange}
                    className="block w-full cursor-pointer rounded-xl border border-dashed border-border-strong bg-surface-muted/40 px-3 py-2.5 text-xs text-ink file:mr-3 file:rounded-lg file:border-0 file:bg-primary-soft file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary"
                  />
                  {importFileName ? (
                    <p className="text-[11px] font-medium text-primary">
                      Selected: {importFileName}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="efset-import-notes"
                    className="text-xs font-semibold text-ink"
                  >
                    Notes / Context{" "}
                    <span className="font-normal text-ink-muted">
                      (optional)
                    </span>
                  </label>
                  <Input
                    id="efset-import-notes"
                    value={importNotes}
                    onChange={(e) => setImportNotes(e.target.value)}
                    placeholder="e.g. EF SET 50m C1 — 68/100"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={importingResult}
                  className="w-full gap-2"
                >
                  {importingResult ? (
                    <>
                      <Loader2
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                      Extracting Score…
                    </>
                  ) : (
                    <>
                      <Sparkles className="size-4" aria-hidden="true" />
                      Import &amp; Sync Timeline
                    </>
                  )}
                </Button>

                {importNoteAr ? (
                  <ArText
                    as="p"
                    className="rounded-xl border border-success/30 bg-success-soft/45 px-3 py-2 text-xs text-ink"
                  >
                    {importNoteAr}
                  </ArText>
                ) : null}
              </form>
            </CardContent>
          </Card>
        </div>
    </>
  );
}
