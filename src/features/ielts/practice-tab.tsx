import {
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Headphones,
  Loader2,
  Mic,
  MicOff,
  Sparkles,
} from "lucide-react";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { IeltsShared } from "@/features/ielts/suite-types";
import { formatClock } from "@/features/ielts/suite-types";
import type { PracticeDrills } from "@/features/ielts/use-practice-drills";

/** Tab 2: Speaking mock (Parts 1–3) and Reading/Listening drills. */
export function PracticeTab({
  studio,
  shared,
}: {
  studio: PracticeDrills;
  shared: IeltsShared;
}) {
  const {
    activeListeningDrill,
    activeReadingDrill,
    activeSpeakingPrompt,
    gradingListening,
    gradingReading,
    gradingSpeaking,
    handleGradeDrill,
    handleGradeSpeaking,
    isRecordingMic,
    listeningAnswers,
    listeningResult,
    practiceSubMode,
    readingAnswers,
    readingResult,
    revealListeningScript,
    setListeningAnswers,
    setListeningResult,
    setPracticeSubMode,
    setReadingAnswers,
    setReadingResult,
    setRevealListeningScript,
    setSelectedListeningId,
    setSelectedReadingId,
    setSelectedSpeakingId,
    setSpeakingResult,
    setSpeakingText,
    setSpeakingTimerMode,
    setSpeakingTimerSec,
    speakingResult,
    speakingText,
    speakingTimerMode,
    speakingTimerSec,
    toggleMicDictation,
  } = studio;
  const { ieltsData } = shared;
  return (
    <>
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "speaking", label: "Speaking Mock (Parts 1–3)", icon: Mic },
              { id: "reading", label: "Reading Drills", icon: BookOpen },
              { id: "listening", label: "Listening Drills", icon: Headphones },
            ] as const
          ).map((sub) => {
            const Icon = sub.icon;
            const active = practiceSubMode === sub.id;
            return (
              <button
                key={sub.id}
                type="button"
                aria-pressed={active}
                onClick={() => setPracticeSubMode(sub.id)}
                className={cn(
                  "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground shadow-xs"
                    : "border-border-strong bg-surface text-ink hover:bg-surface-muted",
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                {sub.label}
              </button>
            );
          })}
        </div>

        {/* Sub-Mode A: Speaking Mock */}
        {practiceSubMode === "speaking" && activeSpeakingPrompt ? (
          <div className="space-y-5">
            <Card>
              <CardHeader className="border-b border-border/80 bg-surface-muted/35">
                <div className="flex flex-wrap gap-2">
                  {(ieltsData?.prompts.speaking ?? []).map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => {
                        setSelectedSpeakingId(sp.id);
                        setSpeakingResult(null);
                        setSpeakingTimerMode("idle");
                      }}
                      className={cn(
                        "min-h-10 cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                        activeSpeakingPrompt.id === sp.id
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border bg-surface text-ink-muted hover:text-ink",
                      )}
                    >
                      {sp.title}
                    </button>
                  ))}
                </div>
              </CardHeader>

              <CardContent className="space-y-5 pt-5">
                <div className="space-y-3 rounded-2xl border border-border bg-surface-muted/40 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="primary">
                      {activeSpeakingPrompt.part.toUpperCase()}
                    </Badge>
                    <AudioButton
                      text={activeSpeakingPrompt.prompt}
                      accent="UK"
                      label="Hear Examiner"
                      size="sm"
                    />
                  </div>

                  <InteractiveText
                    text={activeSpeakingPrompt.prompt}
                    sourceType="ielts_speaking_prompt"
                    className="text-base font-medium"
                  />

                  {activeSpeakingPrompt.cueBullets ? (
                    <ul className="list-disc space-y-1 pl-5 text-sm text-ink-muted">
                      {activeSpeakingPrompt.cueBullets.map((bullet) => (
                        <li key={bullet}>{bullet}</li>
                      ))}
                    </ul>
                  ) : null}

                  <ArText
                    as="p"
                    className="rounded-xl border border-primary/20 bg-primary-soft/45 px-3.5 py-2 text-xs text-ink"
                  >
                    {activeSpeakingPrompt.guidanceAr}
                  </ArText>
                </div>

                {/* Speaking Timers & Mic Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {activeSpeakingPrompt.prepSeconds > 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={
                          speakingTimerMode === "prep" ? "accent" : "outline"
                        }
                        onClick={() => {
                          setSpeakingTimerMode("prep");
                          setSpeakingTimerSec(
                            activeSpeakingPrompt.prepSeconds,
                          );
                        }}
                      >
                        1m Prep Timer
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant={
                        speakingTimerMode === "speech" ? "primary" : "outline"
                      }
                      onClick={() => {
                        setSpeakingTimerMode("speech");
                        setSpeakingTimerSec(
                          activeSpeakingPrompt.speechSeconds,
                        );
                      }}
                    >
                      {Math.round(activeSpeakingPrompt.speechSeconds / 60)}m
                      Speech Timer
                    </Button>
                    {speakingTimerMode !== "idle" ? (
                      <Badge variant="mono" className="gap-1">
                        <Clock className="size-3" aria-hidden="true" />
                        {speakingTimerMode === "prep" ? "Prep " : "Speak "}
                        {formatClock(speakingTimerSec)}
                      </Badge>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={isRecordingMic ? "danger" : "soft"}
                      onClick={toggleMicDictation}
                      className="gap-1.5"
                    >
                      {isRecordingMic ? (
                        <>
                          <MicOff className="size-3.5" aria-hidden="true" />
                          Stop Mic
                        </>
                      ) : (
                        <>
                          <Mic className="size-3.5" aria-hidden="true" />
                          Record Answer
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setSpeakingText(activeSpeakingPrompt.sampleResponse)
                      }
                    >
                      Use Sample Answer
                    </Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="ielts-speaking-response"
                    className="text-sm font-medium text-ink"
                  >
                    Your Spoken Transcript / Answer
                  </label>
                  <Textarea
                    id="ielts-speaking-response"
                    value={speakingText}
                    onChange={(e) => setSpeakingText(e.target.value)}
                    placeholder="Speak using Record Answer or type your IELTS Speaking answer here..."
                    className="min-h-32"
                  />
                </div>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    onClick={() => void handleGradeSpeaking()}
                    disabled={gradingSpeaking}
                    className="gap-2"
                  >
                    {gradingSpeaking ? (
                      <>
                        <Loader2
                          className="size-4 animate-spin"
                          aria-hidden="true"
                        />
                        Evaluating Fluency &amp; Pronunciation…
                      </>
                    ) : (
                      <>
                        <Sparkles className="size-4" aria-hidden="true" />
                        Grade Speaking Response
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>

            {speakingResult ? (
              <Card className="border-primary/30">
                <CardHeader className="border-b border-border/80 bg-primary-soft/35">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-xl">
                      Speaking Band {speakingResult.overallBand.toFixed(1)}
                    </CardTitle>
                    <Badge variant="mono">
                      {speakingResult.overallBand.toFixed(1)} / 9.0
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-5 pt-5">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {(
                      [
                        {
                          label: "Fluency & Coherence",
                          score: speakingResult.criteria.fluencyCoherence,
                        },
                        {
                          label: "Lexical Resource",
                          score: speakingResult.criteria.lexicalResource,
                        },
                        {
                          label: "Grammar Range",
                          score:
                            speakingResult.criteria.grammaticalRangeAccuracy,
                        },
                        {
                          label: "Pronunciation",
                          score: speakingResult.criteria.pronunciation,
                        },
                      ] as const
                    ).map((c) => (
                      <div
                        key={c.label}
                        className="rounded-xl border border-border bg-surface-muted/40 p-3 space-y-2"
                      >
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-ink-muted">{c.label}</span>
                          <span className="font-mono text-primary">
                            {c.score.toFixed(1)}
                          </span>
                        </div>
                        <Progress value={c.score} max={9} label={c.label} />
                      </div>
                    ))}
                  </div>

                  <ArText
                    as="p"
                    className="rounded-xl border border-border bg-surface-muted/40 p-3.5 text-sm text-ink"
                  >
                    {speakingResult.feedbackAr}
                  </ArText>

                  <div className="space-y-2 rounded-2xl border border-primary/25 bg-primary-soft/35 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="primary">Band 8.5 Spoken Model</Badge>
                      <AudioButton
                        text={speakingResult.band85ModelAnswer}
                        accent="UK"
                        label="Hear Native Delivery"
                        size="sm"
                      />
                    </div>
                    <InteractiveText
                      text={speakingResult.band85ModelAnswer}
                      sourceType="ielts_speaking_model"
                      className="text-sm sm:text-base"
                    />
                  </div>
                </CardContent>
              </Card>
            ) : null}
          </div>
        ) : null}

        {/* Sub-Mode B: Reading Drills */}
        {practiceSubMode === "reading" && activeReadingDrill ? (
          <Card>
            <CardHeader className="border-b border-border/80 bg-surface-muted/35">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  {(ieltsData?.prompts.reading ?? []).map((rd) => (
                    <button
                      key={rd.id}
                      type="button"
                      onClick={() => {
                        setSelectedReadingId(rd.id);
                        setReadingAnswers({});
                        setReadingResult(null);
                      }}
                      className={cn(
                        "min-h-10 cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                        activeReadingDrill.id === rd.id
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border bg-surface text-ink-muted hover:text-ink",
                      )}
                    >
                      {rd.title}
                    </button>
                  ))}
                </div>
                <Badge variant="mono">
                  {activeReadingDrill.cefrLevel} ·{" "}
                  {activeReadingDrill.recommendedMinutes} min
                </Badge>
              </div>
            </CardHeader>

            <CardContent className="space-y-6 pt-5">
              <div className="rounded-2xl border border-border bg-surface-muted/30 p-4 sm:p-6">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <Badge variant="outline">
                    Interactive IELTS Reading Passage
                  </Badge>
                  <AudioButton
                    text={activeReadingDrill.passage}
                    accent="UK"
                    label="Listen"
                    size="sm"
                    variant="outline"
                  />
                </div>
                <InteractiveText
                  text={activeReadingDrill.passage}
                  sourceType="ielts_reading"
                  className="text-sm sm:text-base"
                />
              </div>

              <div className="space-y-4">
                {activeReadingDrill.questions.map((q, idx) => {
                  const reviewed = readingResult?.results.find(
                    (r) => r.questionId === q.id,
                  );
                  return (
                    <div
                      key={q.id}
                      className="rounded-xl border border-border bg-surface p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-primary">
                          Q{idx + 1} · {q.type.replace("_", " ").toUpperCase()}
                        </span>
                        {reviewed ? (
                          <Badge
                            variant={
                              reviewed.isCorrect ? "success" : "danger"
                            }
                          >
                            {reviewed.isCorrect ? "Correct" : "Review"}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-sm font-medium text-ink">
                        {q.prompt}
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {q.options.map((opt) => {
                          const selected = readingAnswers[q.id] === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              aria-pressed={selected}
                              onClick={() =>
                                setReadingAnswers((prev) => ({
                                  ...prev,
                                  [q.id]: opt,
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
                      {reviewed ? (
                        <div className="rounded-lg border border-border bg-surface-muted/50 px-3 py-2 space-y-1">
                          <p className="text-xs font-semibold text-ink">
                            Answer: {reviewed.correctAnswer}
                          </p>
                          <ArText
                            as="p"
                            className="text-xs text-ink-muted"
                          >
                            {reviewed.explanationAr}
                          </ArText>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {readingResult ? (
                <div className="rounded-2xl border border-primary/30 bg-primary-soft/35 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-lg font-bold text-ink">
                      Score: {readingResult.score}/{readingResult.total}
                    </span>
                    <Badge variant="primary">
                      Estimated Reading Band{" "}
                      {readingResult.overallBand.toFixed(1)}
                    </Badge>
                  </div>
                  <ArText as="p" className="text-sm text-ink">
                    {readingResult.feedbackAr}
                  </ArText>
                </div>
              ) : null}

              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={() => void handleGradeDrill("reading")}
                  disabled={gradingReading}
                  className="gap-2"
                >
                  {gradingReading ? (
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                  )}
                  Check Reading Answers
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* Sub-Mode C: Listening Drills */}
        {practiceSubMode === "listening" && activeListeningDrill ? (
          <Card>
            <CardHeader className="border-b border-border/80 bg-surface-muted/35">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  {(ieltsData?.prompts.listening ?? []).map((ld) => (
                    <button
                      key={ld.id}
                      type="button"
                      onClick={() => {
                        setSelectedListeningId(ld.id);
                        setListeningAnswers({});
                        setListeningResult(null);
                        setRevealListeningScript(false);
                      }}
                      className={cn(
                        "min-h-10 cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                        activeListeningDrill.id === ld.id
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border bg-surface text-ink-muted hover:text-ink",
                      )}
                    >
                      {ld.title}
                    </button>
                  ))}
                </div>
                <Badge variant="mono">
                  {activeListeningDrill.accent} ·{" "}
                  {activeListeningDrill.cefrLevel}
                </Badge>
              </div>
            </CardHeader>

            <CardContent className="space-y-6 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-primary-soft/35 p-4">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-ink">
                    Blind Listen First (Zero Subtitles)
                  </p>
                  <ArText as="p" className="text-xs text-ink-muted">
                    اسمع المقطع الأول من غير نص وحل الأسئلة، وبعدها افتح السكريبت لو حابب تتأكد من الكلمات السريعة.
                  </ArText>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <AudioButton
                    text={activeListeningDrill.audioScript}
                    accent={activeListeningDrill.accent}
                    label="Play IELTS Audio"
                    size="md"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setRevealListeningScript((prev) => !prev)
                    }
                    className="gap-1.5"
                  >
                    {revealListeningScript ? (
                      <>
                        <EyeOff className="size-3.5" aria-hidden="true" />
                        Hide Transcript
                      </>
                    ) : (
                      <>
                        <Eye className="size-3.5" aria-hidden="true" />
                        Reveal Transcript
                      </>
                    )}
                  </Button>
                </div>
              </div>

              {revealListeningScript ? (
                <div className="rounded-2xl border border-border bg-surface-muted/40 p-4">
                  <InteractiveText
                    text={activeListeningDrill.audioScript}
                    sourceType="ielts_listening"
                    className="text-sm"
                  />
                </div>
              ) : null}

              <div className="space-y-4">
                {activeListeningDrill.questions.map((q, idx) => {
                  const reviewed = listeningResult?.results.find(
                    (r) => r.questionId === q.id,
                  );
                  return (
                    <div
                      key={q.id}
                      className="rounded-xl border border-border bg-surface p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold text-primary">
                          Q{idx + 1} · {q.type.toUpperCase()}
                        </span>
                        {reviewed ? (
                          <Badge
                            variant={
                              reviewed.isCorrect ? "success" : "danger"
                            }
                          >
                            {reviewed.isCorrect ? "Correct" : "Missed"}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-sm font-medium text-ink">
                        {q.prompt}
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {q.options.map((opt) => {
                          const selected = listeningAnswers[q.id] === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              aria-pressed={selected}
                              onClick={() =>
                                setListeningAnswers((prev) => ({
                                  ...prev,
                                  [q.id]: opt,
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
                      {reviewed ? (
                        <div className="rounded-lg border border-border bg-surface-muted/50 px-3 py-2 space-y-1">
                          <p className="text-xs font-semibold text-ink">
                            Answer: {reviewed.correctAnswer}
                          </p>
                          <ArText
                            as="p"
                            className="text-xs text-ink-muted"
                          >
                            {reviewed.explanationAr}
                          </ArText>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {listeningResult ? (
                <div className="rounded-2xl border border-primary/30 bg-primary-soft/35 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-lg font-bold text-ink">
                      Score: {listeningResult.score}/{listeningResult.total}
                    </span>
                    <Badge variant="primary">
                      Estimated Listening Band{" "}
                      {listeningResult.overallBand.toFixed(1)}
                    </Badge>
                  </div>
                  <ArText as="p" className="text-sm text-ink">
                    {listeningResult.feedbackAr}
                  </ArText>
                </div>
              ) : null}

              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={() => void handleGradeDrill("listening")}
                  disabled={gradingListening}
                  className="gap-2"
                >
                  {gradingListening ? (
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                  )}
                  Check Listening Answers
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : null}
    </>
  );
}
