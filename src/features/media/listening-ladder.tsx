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
  FileText,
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
import type {
  MediaItemDto,
  MediaQuizQuestionDto,
  MediaTranscriptSegmentDto,
} from "@/lib/media/types";
import type { AccentPreference } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

type StudioModeTab = "ladder" | "dictation" | "quiz" | "shadowing";
type LadderStep = 1 | 2 | 3;

const PLAYBACK_SPEEDS = [0.75, 0.85, 1.0, 1.15] as const;

function formatTimecode(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

function toEdgeRate(speed: number): string {
  const delta = Math.round((speed - 1) * 100);
  return delta >= 0 ? `+${delta}%` : `${delta}%`;
}

function SourceTypeIcon({
  sourceType,
}: {
  sourceType: MediaItemDto["sourceType"];
}) {
  if (sourceType === "youtube") {
    return <PlayCircle className="size-3" aria-hidden="true" />;
  }
  if (sourceType === "podcast") {
    return <Headphones className="size-3" aria-hidden="true" />;
  }
  return <FileText className="size-3" aria-hidden="true" />;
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
}

export function ListeningLadder({ item }: ListeningLadderProps) {
  const segments = item.segments;
  const preferredAccent: AccentPreference =
    item.accent === "UK" ? "UK" : "US";

  // Top-level studio mode tabs
  const [activeTab, setActiveTab] = React.useState<StudioModeTab>("ladder");

  // 3-Step Listening Ladder state
  const [ladderStep, setLadderStep] = React.useState<LadderStep>(1);
  const [showArabicTranslations, setShowArabicTranslations] =
    React.useState(true);
  const [step2Answers, setStep2Answers] = React.useState<
    Record<string, number>
  >({});

  // Synced Media Player state
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [playbackSpeed, setPlaybackSpeed] = React.useState<number>(1.0);
  const [currentTimeSec, setCurrentTimeSec] = React.useState(0);
  const [audioLoading, setAudioLoading] = React.useState(false);

  const iframeRef = React.useRef<HTMLIFrameElement | null>(null);
  const externalAudioRef = React.useRef<HTMLAudioElement | null>(null);
  const ttsAudioRef = React.useRef<HTMLAudioElement | null>(null);
  const ttsAbortRef = React.useRef<AbortController | null>(null);
  const ttsObjectUrlRef = React.useRef<string | null>(null);
  const playbackTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(
    null,
  );
  const currentTimeRef = React.useRef(0);
  const lastSpokenSegIdxRef = React.useRef<number | null>(null);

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

  const totalDurationSec = React.useMemo(() => {
    const lastEnd = segments[segments.length - 1]?.endSec ?? 0;
    return Math.max(lastEnd, item.durationSec ?? 0, 30);
  }, [segments, item.durationSec]);

  const activeSegmentIndex = React.useMemo(() => {
    if (segments.length === 0) return 0;
    const found = segments.findIndex(
      (seg) =>
        currentTimeSec >= seg.startSec && currentTimeSec < seg.endSec,
    );
    if (found >= 0) return found;
    if (currentTimeSec >= segments[segments.length - 1].endSec) {
      return segments.length - 1;
    }
    return 0;
  }, [segments, currentTimeSec]);

  const allConnectedSpeech = React.useMemo(() => {
    const combined = segments.map((s) => s.textEn).join(" ");
    return detectConnectedSpeech(combined);
  }, [segments]);

  const stopSegmentAudio = React.useCallback(() => {
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;

    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current.src = "";
      ttsAudioRef.current = null;
    }
    if (ttsObjectUrlRef.current) {
      URL.revokeObjectURL(ttsObjectUrlRef.current);
      ttsObjectUrlRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setAudioLoading(false);
  }, []);

  const stopAllPlayback = React.useCallback(() => {
    if (playbackTimerRef.current) {
      clearInterval(playbackTimerRef.current);
      playbackTimerRef.current = null;
    }
    if (externalAudioRef.current) {
      externalAudioRef.current.pause();
    }
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({ event: "command", func: "pauseVideo", args: [] }),
        "*",
      );
    }
    stopSegmentAudio();
    lastSpokenSegIdxRef.current = null;
    setIsPlaying(false);
  }, [stopSegmentAudio]);

  React.useEffect(() => {
    return () => {
      stopAllPlayback();
    };
  }, [stopAllPlayback]);

  const speakWithWebSpeech = React.useCallback(
    (text: string, speed: number, onEnded?: () => void) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        onEnded?.();
        return;
      }
      const synth = window.speechSynthesis;
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const targetLang = preferredAccent === "UK" ? "en-GB" : "en-US";
      utterance.lang = targetLang;
      utterance.rate = speed;
      const voices = synth.getVoices();
      const match =
        voices.find((v) =>
          v.lang.toLowerCase().startsWith(targetLang.toLowerCase()),
        ) ?? voices.find((v) => v.lang.toLowerCase().startsWith("en"));
      if (match) utterance.voice = match;
      utterance.onend = () => onEnded?.();
      utterance.onerror = () => onEnded?.();
      synth.speak(utterance);
    },
    [preferredAccent],
  );

  const playSegmentViaTts = React.useCallback(
    async (text: string, speed: number, onEnded?: () => void) => {
      stopSegmentAudio();
      const cleanText = text.trim();
      if (!cleanText) {
        onEnded?.();
        return;
      }

      setAudioLoading(true);
      const controller = new AbortController();
      ttsAbortRef.current = controller;

      try {
        const res = await fetch(
          `/api/tts?text=${encodeURIComponent(cleanText)}&accent=${encodeURIComponent(preferredAccent)}&rate=${encodeURIComponent(toEdgeRate(speed))}`,
          { signal: controller.signal },
        );
        if (!res.ok) throw new Error("TTS unavailable");
        const contentType = res.headers.get("content-type") ?? "";
        if (contentType.includes("application/json")) {
          throw new Error("TTS JSON fallback");
        }
        const blob = await res.blob();
        if (blob.size === 0 || controller.signal.aborted) {
          throw new Error("Empty audio");
        }

        const url = URL.createObjectURL(blob);
        ttsObjectUrlRef.current = url;
        const audio = new Audio(url);
        audio.playbackRate = speed;
        ttsAudioRef.current = audio;
        audio.onended = () => {
          setAudioLoading(false);
          onEnded?.();
        };
        audio.onerror = () => {
          setAudioLoading(false);
          speakWithWebSpeech(cleanText, speed, onEnded);
        };
        setAudioLoading(false);
        await audio.play();
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          setAudioLoading(false);
          return;
        }
        setAudioLoading(false);
        speakWithWebSpeech(cleanText, speed, onEnded);
      }
    },
    [preferredAccent, speakWithWebSpeech, stopSegmentAudio],
  );

  const seekToTime = React.useCallback(
    (nextSec: number) => {
      const clamped = Math.max(0, Math.min(totalDurationSec, nextSec));
      currentTimeRef.current = clamped;
      setCurrentTimeSec(clamped);

      if (externalAudioRef.current && item.audioUrl) {
        externalAudioRef.current.currentTime = clamped;
      }
      if (iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage(
          JSON.stringify({
            event: "command",
            func: "seekTo",
            args: [clamped, true],
          }),
          "*",
        );
      }

      if (isPlaying && !item.audioUrl) {
        const targetSegIdx = segments.findIndex(
          (s) => clamped >= s.startSec && clamped < s.endSec,
        );
        const idx = targetSegIdx >= 0 ? targetSegIdx : 0;
        lastSpokenSegIdxRef.current = idx;
        if (segments[idx]) {
          void playSegmentViaTts(segments[idx].textEn, playbackSpeed);
        }
      }
    },
    [
      isPlaying,
      item.audioUrl,
      playbackSpeed,
      playSegmentViaTts,
      segments,
      totalDurationSec,
    ],
  );

  const handleSpeedChange = (nextSpeed: number) => {
    setPlaybackSpeed(nextSpeed);
    if (externalAudioRef.current) {
      externalAudioRef.current.playbackRate = nextSpeed;
    }
    if (ttsAudioRef.current) {
      ttsAudioRef.current.playbackRate = nextSpeed;
    }
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({
          event: "command",
          func: "setPlaybackRate",
          args: [nextSpeed],
        }),
        "*",
      );
    }
  };

  // Synced timeline tick while playing (for segment TTS / YouTube sync)
  React.useEffect(() => {
    if (!isPlaying) {
      if (playbackTimerRef.current) {
        clearInterval(playbackTimerRef.current);
        playbackTimerRef.current = null;
      }
      return;
    }

    if (externalAudioRef.current && item.audioUrl) {
      externalAudioRef.current.playbackRate = playbackSpeed;
      void externalAudioRef.current.play().catch(() => {
        // Fallback to segment TTS if external audio fails
      });
    } else if (segments[activeSegmentIndex]) {
      if (lastSpokenSegIdxRef.current !== activeSegmentIndex) {
        lastSpokenSegIdxRef.current = activeSegmentIndex;
        void playSegmentViaTts(
          segments[activeSegmentIndex].textEn,
          playbackSpeed,
        );
      }
    }

    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({ event: "command", func: "playVideo", args: [] }),
        "*",
      );
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({
          event: "command",
          func: "setPlaybackRate",
          args: [playbackSpeed],
        }),
        "*",
      );
    }

    playbackTimerRef.current = setInterval(() => {
      if (externalAudioRef.current && item.audioUrl && !externalAudioRef.current.paused) {
        const next = externalAudioRef.current.currentTime;
        currentTimeRef.current = next;
        setCurrentTimeSec(next);
        return;
      }

      const next = currentTimeRef.current + 0.25 * playbackSpeed;
      if (next >= totalDurationSec) {
        stopAllPlayback();
        currentTimeRef.current = 0;
        setCurrentTimeSec(0);
        return;
      }

      currentTimeRef.current = next;
      setCurrentTimeSec(next);

      const newIdx = segments.findIndex(
        (s) => next >= s.startSec && next < s.endSec,
      );
      if (
        newIdx >= 0 &&
        newIdx !== lastSpokenSegIdxRef.current &&
        !item.audioUrl
      ) {
        lastSpokenSegIdxRef.current = newIdx;
        void playSegmentViaTts(segments[newIdx].textEn, playbackSpeed);
      }
    }, 250);

    return () => {
      if (playbackTimerRef.current) {
        clearInterval(playbackTimerRef.current);
        playbackTimerRef.current = null;
      }
    };
  }, [
    activeSegmentIndex,
    isPlaying,
    item.audioUrl,
    playbackSpeed,
    playSegmentViaTts,
    segments,
    stopAllPlayback,
    totalDurationSec,
  ]);

  const togglePlayPause = () => {
    if (isPlaying) {
      stopAllPlayback();
    } else {
      setIsPlaying(true);
    }
  };

  const playSingleSegment = (seg: MediaTranscriptSegmentDto, idx: number) => {
    currentTimeRef.current = seg.startSec;
    setCurrentTimeSec(seg.startSec);
    lastSpokenSegIdxRef.current = idx;
    setIsPlaying(true);
    void playSegmentViaTts(seg.textEn, playbackSpeed);
  };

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
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      {/* Breadcrumb & Header */}
      <header className="space-y-3 border-b border-border pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/media"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Back to Media Hub
          </Link>

          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="primary" className="gap-1 capitalize">
              <SourceTypeIcon sourceType={item.sourceType} />
              {item.sourceType}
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

        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          <EnText>{item.title}</EnText>
        </h1>
        {item.creatorName ? (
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
                  Open Original
                </a>
              </>
            ) : null}
          </p>
        ) : null}
      </header>

      {/* Synced Media Player Surface */}
      <Card className="overflow-hidden border-border-strong/70">
        {item.sourceType === "youtube" && item.youtubeVideoId ? (
          <div className="aspect-video w-full bg-black">
            <iframe
              ref={iframeRef}
              src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(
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
            ref={externalAudioRef}
            src={item.audioUrl}
            preload="metadata"
            onEnded={() => stopAllPlayback()}
            className="hidden"
          />
        ) : null}

        {/* Sticky / Unified Playback Speed & 5s Rewind Controls */}
        <CardContent className="sticky top-0 z-20 flex flex-col gap-3 border-t border-border/80 bg-surface/95 p-4 backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={togglePlayPause}
                aria-label={isPlaying ? "Pause playback" : "Play media audio"}
                className="gap-2"
              >
                {audioLoading ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : isPlaying ? (
                  <Pause className="size-4" aria-hidden="true" />
                ) : (
                  <Play className="size-4" aria-hidden="true" />
                )}
                {isPlaying ? "Pause" : "Play Audio"}
              </Button>

              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => seekToTime(currentTimeSec - 5)}
                aria-label="Rewind 5 seconds"
                className="gap-1.5 font-mono text-xs"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                -5s
              </Button>

              <span className="font-mono text-xs text-ink-muted">
                {formatTimecode(currentTimeSec)} /{" "}
                {formatTimecode(totalDurationSec)}
              </span>
            </div>

            {/* Playback Speed Controls */}
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Playback speed"
            >
              <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Speed
              </span>
              {PLAYBACK_SPEEDS.map((speed) => (
                <button
                  key={speed}
                  type="button"
                  aria-pressed={playbackSpeed === speed}
                  onClick={() => handleSpeedChange(speed)}
                  className={cn(
                    "min-h-9 cursor-pointer rounded-full border px-2.5 py-1 font-mono text-xs font-medium transition-colors",
                    playbackSpeed === speed
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border bg-surface-muted text-ink-muted hover:text-ink",
                  )}
                >
                  {speed.toFixed(2).replace(/\.00$/, ".0")}x
                </button>
              ))}
            </div>
          </div>

          <Progress
            value={currentTimeSec}
            max={totalDurationSec}
            label="Media playback progress"
          />
        </CardContent>
      </Card>

      {/* 4 Mode Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(next) => {
          stopSegmentAudio();
          setActiveTab(next as StudioModeTab);
        }}
      >
        <TabsList aria-label="Media study modes">
          <TabsTrigger value="ladder">
            <Headphones className="size-4" aria-hidden="true" />
            3-Step Listening Ladder
          </TabsTrigger>
          <TabsTrigger value="dictation">
            <Ear className="size-4" aria-hidden="true" />
            Dictation Mode
          </TabsTrigger>
          <TabsTrigger value="quiz">
            <HelpCircle className="size-4" aria-hidden="true" />
            Auto-Quiz
          </TabsTrigger>
          <TabsTrigger value="shadowing">
            <Mic className="size-4" aria-hidden="true" />
            Shadowing Studio
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: 3-Step Listening Ladder */}
        <TabsContent value="ladder" className="space-y-5 pt-2">
          {/* Stepper Bar */}
          <div className="grid gap-2 sm:grid-cols-3">
            {(
              [
                {
                  step: 1 as LadderStep,
                  title: "Step 1 · Blind Listen",
                  desc: "Zero subtitles — train your raw ear first",
                },
                {
                  step: 2 as LadderStep,
                  title: "Step 2 · Comprehension",
                  desc: "Test what you caught before reading",
                },
                {
                  step: 3 as LadderStep,
                  title: "Step 3 · Reveal & Decode",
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
                    "flex min-h-14 cursor-pointer flex-col items-start rounded-2xl border p-3.5 text-left transition-colors",
                    active
                      ? "border-primary bg-primary-soft/70 text-ink"
                      : "border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink",
                  )}
                >
                  <span
                    className={cn(
                      "text-xs font-bold uppercase tracking-wider",
                      active ? "text-primary" : "text-ink-muted",
                    )}
                  >
                    {s.title}
                  </span>
                  <span className="mt-0.5 text-xs text-ink-muted">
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="primary" className="gap-1">
                    <EyeOff className="size-3" aria-hidden="true" />
                    Step 1 · Zero Subtitles Mode
                  </Badge>
                  <Badge variant="mono">
                    Segment {activeSegmentIndex + 1} / {segments.length || 1}
                  </Badge>
                </div>
                <CardTitle className="text-xl">
                  Blind Listen — Pure Ear Training
                </CardTitle>
                <CardDescription>
                  The transcript is intentionally hidden so your brain stops
                  relying on reading English subtitles.
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-5">
                <div className="rounded-2xl border border-primary/20 bg-primary-soft/50 p-4">
                  <ArText as="p" className="text-sm font-medium text-ink">
                    اسمع المقطع من غير ما تشوف ولا كلمة. لو حتة فاتتك اضغط{" "}
                    <EnText className="font-mono font-bold">-5s</EnText> أو بطّأ
                    السرعة لـ <EnText className="font-mono font-bold">0.85x</EnText>{" "}
                    واسمعها مرتين قبل ما تروح للخطوة التانية.
                  </ArText>
                </div>

                {/* Segment Progress Chips WITHOUT revealing any English words */}
                <div className="flex flex-wrap gap-2">
                  {segments.map((seg, idx) => (
                    <button
                      key={seg.id}
                      type="button"
                      onClick={() => playSingleSegment(seg, idx)}
                      className={cn(
                        "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-xs transition-colors",
                        idx === activeSegmentIndex
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink",
                      )}
                    >
                      <Volume2 className="size-3.5" aria-hidden="true" />
                      Clip {idx + 1} · {formatTimecode(seg.startSec)}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => seekToTime(currentTimeSec - 5)}
                    className="gap-1.5"
                  >
                    <RotateCcw className="size-4" aria-hidden="true" />
                    Rewind 5s
                  </Button>

                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => setLadderStep(2)}
                    className="gap-2"
                  >
                    Next: Comprehension Check
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                </div>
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
                    to Step 3 or open the Auto-Quiz tab to generate questions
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
                    const isActive = idx === activeSegmentIndex;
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
                            onClick={() => playSingleSegment(seg, idx)}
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
                        void playSegmentViaTts(
                          currentDictationSegment.textEn,
                          playbackSpeed,
                        )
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
