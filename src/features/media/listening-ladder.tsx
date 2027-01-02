"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Ear,
  Eye,
  EyeOff,
  Headphones,
  HelpCircle,
  Loader2,
  Mic,
  Pause,
  Play,
  PlayCircle,
  RotateCcw,
  Sparkles,
  Volume2,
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
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ShadowingStudio } from "@/features/shadowing/shadowing-studio";
import {
  detectConnectedSpeech,
  type ConnectedSpeechPattern,
  type DictationDiffResult,
} from "@/lib/media/dictation";
import { mediaKind } from "@/lib/media/playback";
import type {
  MediaItemDto,
  MediaQuizQuestionDto,
} from "@/lib/media/types";
import type { AccentPreference } from "@/lib/types/domain";
import { cn } from "@/lib/utils";
import { MEDIA_KINDS } from "./media-kinds";
import { YOUTUBE_ORIGIN, useMediaPlayer } from "./use-media-player";

const STUDY_MODES = [
  { value: "ladder", label: "Listen", Icon: Headphones },
  { value: "dictation", label: "Dictation", Icon: Ear },
  { value: "quiz", label: "Quiz", Icon: HelpCircle },
  { value: "shadowing", label: "Shadowing", Icon: Mic },
] as const;
type StudyMode = (typeof STUDY_MODES)[number]["value"];
type LadderStep = 1 | 2 | 3;

const PLAYBACK_SPEEDS = [0.75, 0.85, 1.0, 1.15] as const;

function formatTimecode(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

interface QuizQuestionListProps {
  questions: MediaQuizQuestionDto[];
  answers: Record<string, number>;
  onSelectAnswer: (questionId: string, optionIdx: number) => void;
  showTypeBadge?: boolean;
}

function QuizQuestionList({
  questions,
  answers,
  onSelectAnswer,
  showTypeBadge = false,
}: QuizQuestionListProps) {
  return (
    <div className="space-y-4">
      {questions.map((q, idx) => {
        const picked = answers[q.id];
        const answered = picked !== undefined;
        const isCorrect = picked === q.correctIndex;

        return (
          <div
            key={q.id}
            className="space-y-3 rounded-2xl border border-border bg-surface-muted/35 p-4"
          >
            {showTypeBadge ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="outline" className="text-[11px] uppercase">
                  {q.type.replace("_", " ")}
                </Badge>
              </div>
            ) : null}

            <EnText as="p" className="text-sm font-semibold text-ink">
              {idx + 1}. {q.question}
            </EnText>

            <div className="grid gap-2 sm:grid-cols-2">
              {q.options.map((opt, optIdx) => {
                const chosen = picked === optIdx;
                const right = optIdx === q.correctIndex;

                return (
                  <button
                    key={`${q.id}-${optIdx}`}
                    type="button"
                    aria-pressed={chosen}
                    onClick={() => onSelectAnswer(q.id, optIdx)}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors",
                      !answered &&
                        "border-border bg-surface text-ink hover:border-primary/40 hover:bg-primary-soft/30",
                      answered &&
                        right &&
                        "border-success/50 bg-success-soft text-success",
                      answered &&
                        chosen &&
                        !right &&
                        "border-danger/50 bg-danger-soft text-danger",
                      answered &&
                        !chosen &&
                        !right &&
                        "border-border bg-surface text-ink-muted opacity-70",
                    )}
                  >
                    <EnText>{opt}</EnText>
                    {answered && right ? (
                      <CheckCircle2
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />
                    ) : answered && chosen && !right ? (
                      <XCircle
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>

            {answered ? (
              <div
                className={cn(
                  "rounded-xl border px-3.5 py-2.5",
                  isCorrect
                    ? "border-success/35 bg-success-soft/55"
                    : "border-accent/35 bg-accent-soft/55",
                )}
              >
                <ArText as="p" className="text-xs text-ink">
                  {isCorrect ? "ممتاز! " : "خد بالك: "}
                  {q.explanationAr}
                </ArText>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export interface ListeningLadderProps {
  item: MediaItemDto;
  /** The tab it opens on: one of the study modes. */
  initialMode?: string;
}

export function ListeningLadder({ item, initialMode }: ListeningLadderProps) {
  const kind = MEDIA_KINDS[mediaKind(item)];
  const segments = item.segments;
  const preferredAccent: AccentPreference =
    item.accent === "UK" ? "UK" : "US";

  // Top-level studio mode tabs
  const [activeTab, setActiveTab] = React.useState<StudyMode>(
    STUDY_MODES.find(({ value }) => value === initialMode)?.value ?? "ladder",
  );
  /** The video beside a drill, once it was asked for. */
  const [videoOpen, setVideoOpen] = React.useState(false);

  // 3-Step Listening Ladder state
  const [ladderStep, setLadderStep] = React.useState<LadderStep>(1);
  const [showArabicTranslations, setShowArabicTranslations] =
    React.useState(true);
  const [step2Answers, setStep2Answers] = React.useState<
    Record<string, number>
  >({});

  const {
    source,
    isPlaying,
    currentTimeSec,
    totalDurationSec,
    activeLine,
    speed: playbackSpeed,
    toggle,
    stop,
    rewind,
    setSpeed,
    readLine,
    playLine,
    iframeRef,
    audioRef,
    audioProps,
  } = useMediaPlayer(item);

  // Dictation state
  const [dictationSegIdx, setDictationSegIdx] = React.useState(0);
  const [dictationInput, setDictationInput] = React.useState("");
  const [dictationLoading, setDictationLoading] = React.useState(false);
  const dictationRequestRef = React.useRef<AbortController | null>(null);
  const [dictationRevealTarget, setDictationRevealTarget] =
    React.useState(false);
  const [dictationResult, setDictationResult] = React.useState<{
    diff: DictationDiffResult;
    connectedSpeech: ConnectedSpeechPattern[];
    coachTipAr: string;
    attemptText: string;
    aiTip: boolean;
    canAskAi: boolean;
  } | null>(null);

  // Auto-Quiz tab state
  const [quizQuestions, setQuizQuestions] = React.useState<
    MediaQuizQuestionDto[]
  >(item.comprehensionCheck ?? []);
  const [quizAnswers, setQuizAnswers] = React.useState<Record<string, number>>(
    {},
  );
  const [quizLoading, setQuizLoading] = React.useState(false);
  const [quizMeta, setQuizMeta] = React.useState<{
    cached: boolean;
    model: string;
  } | null>(null);

  const allConnectedSpeech = React.useMemo(() => {
    const combined = segments.map((s) => s.textEn).join(" ");
    return detectConnectedSpeech(combined);
  }, [segments]);

  const handleSubmitDictation = (event: React.FormEvent) => {
    event.preventDefault();
    if (!dictationInput.trim()) {
      toast.error("Type what you heard first before checking.");
      return;
    }
    void checkDictation(dictationInput, false);
  };

  /** Moves to another line and drops the check still running for the old one. */
  const goToDictationSegment = (idx: number) => {
    dictationRequestRef.current?.abort();
    setDictationLoading(false);
    setDictationSegIdx(idx);
    setDictationInput("");
    setDictationResult(null);
    setDictationRevealTarget(false);
  };

  const checkDictation = async (attemptText: string, withAiTip: boolean) => {
    const currentSeg = segments[dictationSegIdx];
    if (!currentSeg || dictationLoading) return;

    const request = new AbortController();
    dictationRequestRef.current = request;
    setDictationLoading(true);
    try {
      const response = await fetch("/api/media/dictation", {
        method: "POST",
        signal: request.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetText: currentSeg.textEn,
          attemptText,
          withAiTip,
          mediaId: item.id,
          segmentId: currentSeg.id,
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        diff?: DictationDiffResult;
        connectedSpeech?: ConnectedSpeechPattern[];
        coachTipAr?: string;
        aiTip?: boolean;
        canAskAi?: boolean;
        error?: string;
      } | null;
      if (request.signal.aborted) return;

      if (!response.ok || !body?.diff) {
        toast.error(body?.error || "Could not evaluate dictation.");
        return;
      }

      setDictationResult({
        diff: body.diff,
        connectedSpeech: body.connectedSpeech ?? [],
        coachTipAr: body.coachTipAr ?? body.diff.feedbackAr,
        attemptText,
        aiTip: body.aiTip ?? false,
        canAskAi: body.canAskAi ?? false,
      });
      if (withAiTip && !body.aiTip) {
        toast.error("The AI tip isn't available right now. Try again in a moment.");
      }
    } catch {
      if (!request.signal.aborted) toast.error("Network error while checking dictation.");
    } finally {
      if (!request.signal.aborted) setDictationLoading(false);
    }
  };

  const handleGenerateQuiz = async () => {
    if (quizLoading) return;
    setQuizLoading(true);
    try {
      const response = await fetch(`/api/media/${item.id}/quiz`, {
        method: "POST",
      });
      const body = (await response.json().catch(() => null)) as {
        questions?: MediaQuizQuestionDto[];
        cached?: boolean;
        model?: string;
        error?: string;
      } | null;

      if (!response.ok || !body?.questions) {
        toast.error(body?.error || "Could not generate Auto-Quiz.");
        return;
      }

      setQuizQuestions(body.questions);
      setQuizAnswers({});
      setQuizMeta({
        cached: Boolean(body.cached),
        model: body.model ?? "gemini-helium",
      });
      toast.success(
        body.cached
          ? "Loaded Auto-Quiz from instant cache!"
          : "Generated fresh Auto-Quiz!",
      );
    } catch {
      toast.error("Network error while generating Auto-Quiz.");
    } finally {
      setQuizLoading(false);
    }
  };

  const step2Questions = item.comprehensionCheck ?? quizQuestions;
  const currentDictationSegment = segments[dictationSegIdx];

  return (
    <div data-page-actions="true" className="mx-auto flex max-w-5xl flex-col gap-5">
      {/* Breadcrumb & Header */}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/media"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Back to Media Hub
          </Link>

          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="primary" className="gap-1">
              <kind.Icon className="size-3" aria-hidden="true" />
              {kind.label}
            </Badge>
            <Badge variant="mono">{item.cefrLevel}</Badge>
            {item.accent ? (
              <Badge variant="outline">{item.accent} Accent</Badge>
            ) : null}
            <Badge variant="outline" className="gap-1 font-mono">
              <Clock className="size-3" aria-hidden="true" />
              {formatTimecode(totalDurationSec)}
            </Badge>
          </div>
        </div>

        <h1 className="font-display text-xl font-bold tracking-tight text-ink sm:text-3xl">
          <EnText>{item.title}</EnText>
        </h1>
        {item.creatorName && activeTab !== "shadowing" ? (
          <p className="text-xs text-ink-muted">
            Source: <span className="font-semibold text-ink">{item.creatorName}</span>
            {item.sourceUrl ? (
              <>
                {" "}
                ·{" "}
                <a
                  href={item.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary underline-offset-2 hover:underline"
                >
                  {kind === MEDIA_KINDS.drill ? "Related page" : "Open original"}
                </a>
              </>
            ) : null}
          </p>
        ) : null}
      </header>

      {/* Shadowing has its own sound buttons. Hidden, not removed: a video must still say it paused. */}
      <Card className={cn("overflow-hidden", activeTab === "shadowing" && source === "voice" && "hidden")}>
        {item.youtubeVideoId && (source === "video" || videoOpen) ? (
          <div className="aspect-video w-full bg-black">
            <iframe
              ref={iframeRef}
              src={`${YOUTUBE_ORIGIN}/embed/${encodeURIComponent(
                item.youtubeVideoId,
              )}?enablejsapi=1&rel=0`}
              title={item.title}
              loading="lazy"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="h-full w-full border-0"
            />
          </div>
        ) : null}

        {item.audioUrl ? (
          <audio
            ref={audioRef}
            {...audioProps}
            src={item.audioUrl}
            preload="metadata"
            className="hidden"
          />
        ) : null}

        <CardContent className="flex flex-col gap-4 p-4 sm:p-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggle}
              aria-label={isPlaying ? "Pause playback" : "Play media audio"}
              className="flex size-14 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md transition-colors hover:bg-primary-hover"
            >
              {isPlaying ? (
                <Pause className="size-6 fill-current" aria-hidden="true" />
              ) : (
                <Play className="size-6 translate-x-0.5 fill-current" aria-hidden="true" />
              )}
            </button>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-semibold text-ink">
                  Line {activeLine + 1} of {segments.length || 1}
                </span>
                <span className="font-mono text-xs text-ink-muted">
                  {formatTimecode(currentTimeSec)} / {formatTimecode(totalDurationSec)}
                </span>
              </div>
              <Progress value={currentTimeSec} max={totalDurationSec} label="Media playback progress" />
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={rewind}
              aria-label="Rewind 5 seconds"
              className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1 rounded-full border border-border-strong px-2 font-mono text-xs text-ink transition-colors hover:bg-surface-muted sm:flex-none sm:px-4"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              -5s
            </button>
            <div className="flex flex-[4] gap-1.5 sm:flex-none" role="group" aria-label="Playback speed">
              {PLAYBACK_SPEEDS.map((speed) => (
                <button
                  key={speed}
                  type="button"
                  aria-pressed={playbackSpeed === speed}
                  onClick={() => setSpeed(speed)}
                  className={cn(
                    "min-h-11 flex-1 cursor-pointer rounded-full border px-1 font-mono text-xs font-medium transition-colors sm:px-4",
                    playbackSpeed === speed
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border bg-surface-muted text-ink-muted hover:text-ink",
                  )}
                >
                  {speed}x
                </button>
              ))}
            </div>
          </div>

          {source === "voice" ? (
            <div className="space-y-2 border-t border-border pt-3">
              <ArText as="p" className="text-xs text-ink-muted">
                ده تمرين صوت: جهازك هو اللي بيقرا الجمل.
                {item.youtubeVideoId ? " وفيه فيديو عن نفس الموضوع، بس كلامه مختلف عن الجمل دي." : null}
              </ArText>
              {item.youtubeVideoId && !videoOpen ? (
                <Button variant="outline" size="sm" onClick={() => setVideoOpen(true)}>
                  <PlayCircle className="size-4" aria-hidden="true" />
                  Watch the related video
                </Button>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* 4 Mode Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(next) => {
          stop();
          setActiveTab(next as StudyMode);
        }}
      >
        {/* All four fit a phone: a tab off the screen is a tab nobody finds. */}
        <TabsList aria-label="Media study modes" className="grid grid-cols-4 gap-0">
          {STUDY_MODES.map(({ value, label, Icon }) => (
            <TabsTrigger
              key={value}
              value={value}
              className="flex-col gap-1 px-1 text-xs sm:flex-row sm:gap-1.5 sm:text-sm"
            >
              <Icon className="size-5 sm:size-4" aria-hidden="true" />
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* TAB 1: 3-Step Listening Ladder */}
        <TabsContent value="ladder" className="space-y-5 pt-2">
          {/* Stepper Bar */}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                {
                  step: 1 as LadderStep,
                  title: "1 · Listen",
                  desc: "Zero subtitles — train your raw ear first",
                },
                {
                  step: 2 as LadderStep,
                  title: "2 · Check",
                  desc: "Test what you caught before reading",
                },
                {
                  step: 3 as LadderStep,
                  title: "3 · Read",
                  desc: "Synced transcript + fast speech reductions",
                },
              ] as const
            ).map((s) => {
              const active = ladderStep === s.step;
              return (
                <button
                  key={s.step}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLadderStep(s.step)}
                  className={cn(
                    "flex min-h-11 cursor-pointer flex-col items-center justify-center rounded-2xl border p-2 text-center transition-colors sm:items-start sm:p-3.5 sm:text-left",
                    active
                      ? "border-primary bg-primary-soft/70 text-ink"
                      : "border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink",
                  )}
                >
                  <span
                    className={cn(
                      "text-sm font-bold",
                      active ? "text-primary" : "text-ink-muted",
                    )}
                  >
                    {s.title}
                  </span>
                  <span className="mt-0.5 hidden text-xs text-ink-muted sm:block">
                    {s.desc}
                  </span>
                </button>
              );
            })}
          </div>

          {/* STEP 1: Blind Listen (Zero Subtitles) */}
          {ladderStep === 1 ? (
            <Card className="border-primary/25 bg-gradient-to-br from-surface via-surface to-primary-soft/30">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <EyeOff className="size-4 text-primary" aria-hidden="true" />
                  Listen without reading
                </CardTitle>
                <ArText as="p" className="text-sm text-ink-muted">
                  اسمع المقطع من غير ما تشوف ولا كلمة. لو حتة فاتتك اضغط{" "}
                  <EnText className="font-mono font-bold">-5s</EnText> أو بطّأ السرعة لـ{" "}
                  <EnText className="font-mono font-bold">0.85x</EnText> واسمعها تاني.
                </ArText>
              </CardHeader>

              <CardContent className="space-y-5">
                {/* Segment Progress Chips WITHOUT revealing any English words */}
                <div className="flex flex-wrap gap-2">
                  {segments.map((seg, idx) => (
                    <button
                      key={seg.id}
                      type="button"
                      onClick={() => playLine(idx)}
                      className={cn(
                        "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-xs transition-colors",
                        idx === activeLine
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink",
                      )}
                    >
                      <Volume2 className="size-3.5" aria-hidden="true" />
                      Clip {idx + 1} · {formatTimecode(seg.startSec)}
                    </button>
                  ))}
                </div>

                <Button
                  type="button"
                  variant="primary"
                  onClick={() => setLadderStep(2)}
                  className="w-full sm:w-auto"
                >
                  Next: check what you understood
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {/* STEP 2: Comprehension Check */}
          {ladderStep === 2 ? (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="accent">Step 2 · Comprehension Check</Badge>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setStep2Answers({})}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    Reset Answers
                  </Button>
                </div>
                <CardTitle className="text-xl">
                  Test What You Understood Before Seeing Text
                </CardTitle>
                <CardDescription>
                  Answer {step2Questions.length} quick questions, then unlock the
                  synced interactive transcript.
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                {step2Questions.length === 0 ? (
                  <div className="rounded-xl border border-border bg-surface-muted/50 p-4 text-sm text-ink-muted">
                    No pre-seeded check questions for this custom clip yet — jump
                    to Step 3 or open the Quiz tab to generate questions
                    instantly.
                  </div>
                ) : (
                  <QuizQuestionList
                    questions={step2Questions}
                    answers={step2Answers}
                    onSelectAnswer={(qId, optIdx) =>
                      setStep2Answers((prev) => ({ ...prev, [qId]: optIdx }))
                    }
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setLadderStep(1)}
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                    Back to Blind Listen
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => setLadderStep(3)}
                    className="gap-2"
                  >
                    Unlock Step 3: Reveal &amp; Decode Fast Speech
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* STEP 3: Reveal & Decode Fast Speech */}
          {ladderStep === 3 ? (
            <div className="space-y-5">
              {/* Fast Speech Summary Card */}
              {allConnectedSpeech.length > 0 ? (
                <Card className="border-accent/30 bg-accent-soft/35">
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="flex items-center gap-2 text-base">
                        <Sparkles
                          className="size-4 text-accent-ink"
                          aria-hidden="true"
                        />
                        Fast Native Connected Speech Detected (
                        {allConnectedSpeech.length})
                      </CardTitle>
                      <Badge variant="accent">Movies &amp; Podcasts Key</Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="grid gap-2.5 sm:grid-cols-2">
                    {allConnectedSpeech.map((pattern) => (
                      <div
                        key={pattern.pattern}
                        className="rounded-xl border border-accent/25 bg-surface p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <EnText className="text-xs font-bold text-ink">
                            {pattern.pattern}
                          </EnText>
                          <Badge variant="mono" className="text-[11px]">
                            {pattern.spokenForm}
                          </Badge>
                        </div>
                        <ArText
                          as="p"
                          className="mt-1.5 text-xs text-ink-muted"
                        >
                          {pattern.explanationAr}
                        </ArText>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ) : null}

              {/* Interactive Transcript Card */}
              <Card>
                <CardHeader className="border-b border-border/80 bg-surface-muted/40">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-lg">
                        <BookOpen
                          className="size-4 text-primary"
                          aria-hidden="true"
                        />
                        Synced Interactive Transcript
                      </CardTitle>
                      <CardDescription>
                        Tap any word for Egyptian Arabic meaning &amp; FSRS
                        saving, or click a timestamp to jump &amp; listen.
                      </CardDescription>
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setShowArabicTranslations((prev) => !prev)
                      }
                      aria-pressed={showArabicTranslations}
                      className="gap-1.5"
                    >
                      {showArabicTranslations ? (
                        <>
                          <EyeOff className="size-3.5" aria-hidden="true" />
                          Hide Egyptian Arabic
                        </>
                      ) : (
                        <>
                          <Eye className="size-3.5" aria-hidden="true" />
                          Show Egyptian Arabic
                        </>
                      )}
                    </Button>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3.5 pt-5">
                  {segments.map((seg, idx) => {
                    const isActive = idx === activeLine;
                    const segReductions = detectConnectedSpeech(seg.textEn);

                    return (
                      <div
                        key={seg.id}
                        className={cn(
                          "rounded-2xl border p-4 transition-colors",
                          isActive
                            ? "border-primary/45 bg-primary-soft/30"
                            : "border-border bg-surface",
                        )}
                      >
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => playLine(idx)}
                            className={cn(
                              "inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-xs font-medium transition-colors",
                              isActive
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-surface-muted text-ink-muted hover:text-ink",
                            )}
                          >
                            <Play className="size-3" aria-hidden="true" />
                            {formatTimecode(seg.startSec)}
                          </button>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {segReductions.map((red) => (
                              <Badge
                                key={`${seg.id}-${red.pattern}`}
                                variant="accent"
                                className="text-[11px]"
                              >
                                {red.pattern} → {red.spokenForm.split(" ")[0]}
                              </Badge>
                            ))}
                            <AudioButton
                              text={seg.textEn}
                              accent={preferredAccent}
                              label=""
                              size="sm"
                              variant="ghost"
                            />
                          </div>
                        </div>

                        <InteractiveText
                          text={seg.textEn}
                          sourceType={item.sourceType}
                          sourceUrl={item.sourceUrl ?? undefined}
                          className="text-base leading-relaxed"
                        />

                        {showArabicTranslations && seg.translationAr ? (
                          <div className="mt-2.5 rounded-xl border border-border/70 bg-surface-muted/50 px-3 py-2">
                            <ArText
                              as="p"
                              className="text-xs font-medium text-ink-muted"
                            >
                              {seg.translationAr}
                            </ArText>
                          </div>
                        ) : null}

                        {segReductions.length > 0 ? (
                          <div className="mt-2.5 space-y-1">
                            {segReductions.map((red) => (
                              <ArText
                                key={`${seg.id}-ar-${red.pattern}`}
                                as="p"
                                className="text-[11px] text-accent-ink"
                              >
                                • <EnText className="font-mono font-semibold">{red.spokenForm}</EnText>:{" "}
                                {red.explanationAr}
                              </ArText>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            </div>
          ) : null}
        </TabsContent>

        {/* TAB 2: Dictation Mode (Ear Training) */}
        <TabsContent value="dictation" className="space-y-5 pt-2">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="primary" className="gap-1">
                  <Ear className="size-3" aria-hidden="true" />
                  Dictation Mode · Weak Forms Ear Lab
                </Badge>
                <span className="font-mono text-xs text-ink-muted">
                  Segment {dictationSegIdx + 1} of {segments.length || 1}
                </span>
              </div>
              <CardTitle className="text-xl">
                Listen &amp; Type Every Word You Hear
              </CardTitle>
              <CardDescription>
                Train your ear to catch reduced function words like{" "}
                <span className="font-mono text-xs text-ink">
                  have, been, of, to, would&apos;ve
                </span>
                .
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-5">
              {/* Segment Navigation */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {segments.map((seg, idx) => (
                    <button
                      key={seg.id}
                      type="button"
                      aria-pressed={dictationSegIdx === idx}
                      onClick={() => {
                        goToDictationSegment(idx);
                      }}
                      className={cn(
                        "min-h-9 min-w-9 cursor-pointer rounded-xl border px-2.5 font-mono text-xs font-medium",
                        dictationSegIdx === idx
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border bg-surface-muted text-ink-muted",
                      )}
                    >
                      #{idx + 1}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={dictationSegIdx === 0}
                    onClick={() => {
                      goToDictationSegment(Math.max(0, dictationSegIdx - 1));
                    }}
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                    Prev
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={dictationSegIdx >= segments.length - 1}
                    onClick={() => {
                      goToDictationSegment(
                        Math.min(segments.length - 1, dictationSegIdx + 1),
                      );
                    }}
                  >
                    Next
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>

              {currentDictationSegment ? (
                <>
                  {/* Audio Trigger */}
                  <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface-muted/45 p-4">
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() =>
                        readLine(currentDictationSegment.textEn)
                      }
                      className="gap-2"
                    >
                      <Volume2 className="size-4" aria-hidden="true" />
                      Play Segment ({playbackSpeed}x)
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDictationRevealTarget((prev) => !prev)}
                    >
                      {dictationRevealTarget ? "Hide Target" : "Peek Answer"}
                    </Button>
                  </div>

                  {dictationRevealTarget ? (
                    <div className="rounded-xl border border-border bg-surface-muted/60 p-3.5">
                      <EnText as="p" className="text-sm font-medium text-ink">
                        {currentDictationSegment.textEn}
                      </EnText>
                    </div>
                  ) : null}

                  <form
                    onSubmit={handleSubmitDictation}
                    className="space-y-3"
                  >
                    <label
                      htmlFor="dictation-attempt-input"
                      className="block text-xs font-semibold uppercase tracking-wider text-ink-muted"
                    >
                      What did you hear?
                    </label>
                    <Textarea
                      id="dictation-attempt-input"
                      rows={3}
                      value={dictationInput}
                      onChange={(e) => setDictationInput(e.target.value)}
                      placeholder="Type the English sentence you heard..."
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={dictationLoading}
                      className="gap-2"
                    >
                      {dictationLoading ? (
                        <>
                          <Loader2
                            className="size-4 animate-spin"
                            aria-hidden="true"
                          />
                          Analyzing Weak Forms…
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="size-4" aria-hidden="true" />
                          Check Dictation
                        </>
                      )}
                    </Button>
                  </form>

                  {/* Word-by-Word Diff Output */}
                  {dictationResult ? (
                    <div className="space-y-4 rounded-2xl border border-border bg-surface-muted/35 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={
                              dictationResult.diff.accuracyPercent >= 85
                                ? "success"
                                : "accent"
                            }
                            className="font-mono text-sm"
                          >
                            {dictationResult.diff.accuracyPercent}% Accuracy
                          </Badge>
                          <span className="text-xs text-ink-muted">
                            {dictationResult.diff.correctCount} /{" "}
                            {dictationResult.diff.totalCount} words matched
                          </span>
                        </div>

                        {dictationResult.diff.missedWeakForms.length > 0 ? (
                          <Badge variant="danger">
                            {dictationResult.diff.missedWeakForms.length} missed
                            weak forms
                          </Badge>
                        ) : null}
                      </div>

                      {/* Word Tokens */}
                      <div
                        dir="ltr"
                        lang="en"
                        className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-surface p-3.5"
                      >
                        {dictationResult.diff.tokens.map((tok, idx) => (
                          <span
                            key={`${tok.target}-${idx}`}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium",
                              tok.status === "correct" &&
                                "border-success/35 bg-success-soft text-success",
                              tok.status === "missed" &&
                                "border-accent/45 bg-accent-soft text-accent-ink",
                              tok.status === "mismatch" &&
                                "border-danger/45 bg-danger-soft text-danger",
                            )}
                          >
                            <span>{tok.target}</span>
                            {tok.status === "mismatch" && tok.actual ? (
                              <span className="font-mono text-[10px] opacity-80">
                                ({tok.actual})
                              </span>
                            ) : null}
                          </span>
                        ))}
                      </div>

                      {/* Egyptian Arabic Coach Tip */}
                      <div className="rounded-xl border border-primary/20 bg-primary-soft/45 p-3.5">
                        <ArText as="p" className="text-sm font-medium text-ink">
                          {dictationResult.coachTipAr}
                        </ArText>
                        {dictationResult.canAskAi && !dictationResult.aiTip ? (
                          <Button
                            type="button"
                            variant="outline"
                            className="mt-3 min-h-11"
                            disabled={dictationLoading}
                            onClick={() =>
                              void checkDictation(dictationResult.attemptText, true)
                            }
                          >
                            <Sparkles className="size-4" aria-hidden="true" />
                            Explain my mistakes
                          </Button>
                        ) : null}
                      </div>

                      {/* Detailed Weak-Form Explanations */}
                      {dictationResult.diff.tokens.some(
                        (t) => t.status !== "correct" && t.weakFormHintAr,
                      ) ? (
                        <div className="space-y-2">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                            Why Those Words Sounded Blended
                          </h3>
                          {dictationResult.diff.tokens
                            .filter(
                              (t) => t.status !== "correct" && t.weakFormHintAr,
                            )
                            .map((tok, idx) => (
                              <div
                                key={`${tok.target}-hint-${idx}`}
                                className="rounded-xl border border-border bg-surface p-3"
                              >
                                <div className="flex items-center gap-2">
                                  <Badge
                                    variant={
                                      tok.isWeakForm ? "accent" : "danger"
                                    }
                                    className="font-mono"
                                  >
                                    {tok.target}
                                  </Badge>
                                  {tok.isWeakForm ? (
                                    <span className="text-[11px] font-medium text-accent-ink">
                                      Weak Form / Reduction
                                    </span>
                                  ) : null}
                                </div>
                                <ArText
                                  as="p"
                                  className="mt-1.5 text-xs text-ink-muted"
                                >
                                  {tok.weakFormHintAr}
                                </ArText>
                              </div>
                            ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: Auto-Quiz */}
        <TabsContent value="quiz" className="space-y-5 pt-2">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="primary" className="gap-1">
                      <Sparkles className="size-3" aria-hidden="true" />
                      1-Tap Auto-Quiz
                    </Badge>
                    {quizMeta ? (
                      <Badge variant="outline" className="text-[11px]">
                        {quizMeta.cached ? "Instant cache" : quizMeta.model}
                      </Badge>
                    ) : null}
                  </div>
                  <CardTitle className="text-xl">
                    Comprehension, Gap-Fill &amp; Vocab Check
                  </CardTitle>
                  <CardDescription>
                    Auto-generated from this exact transcript and cached in{" "}
                    <span className="font-mono text-xs">ai_cache</span>.
                  </CardDescription>
                </div>

                <Button
                  type="button"
                  variant="primary"
                  onClick={() => void handleGenerateQuiz()}
                  disabled={quizLoading}
                  className="gap-2"
                >
                  {quizLoading ? (
                    <>
                      <Loader2
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                      Generating Quiz…
                    </>
                  ) : (
                    <>
                      <Sparkles className="size-4" aria-hidden="true" />
                      Generate Auto-Quiz
                    </>
                  )}
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {quizQuestions.length === 0 ? (
                <div className="rounded-2xl border border-border bg-surface-muted/45 p-6 text-center">
                  <p className="text-sm font-medium text-ink">
                    Click “Generate Auto-Quiz” above to build a tailored quiz.
                  </p>
                </div>
              ) : (
                <QuizQuestionList
                  questions={quizQuestions}
                  answers={quizAnswers}
                  showTypeBadge
                  onSelectAnswer={(qId, optIdx) =>
                    setQuizAnswers((prev) => ({ ...prev, [qId]: optIdx }))
                  }
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: Shadowing Studio */}
        <TabsContent value="shadowing" className="pt-2">
          <ShadowingStudio
            segments={item.segments}
            mediaTitle={item.title}
            accent={preferredAccent}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
