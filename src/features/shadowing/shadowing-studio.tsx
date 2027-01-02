"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertCircle,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Mic,
  Play,
  Repeat,
  RotateCcw,
  Sparkles,
  Square,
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
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type {
  MediaTranscriptSegmentDto,
  ShadowingEvaluationResult,
} from "@/lib/media/types";
import { takeSound } from "@/lib/media/one-sound";
import { speak, stopSpeaking } from "@/lib/speech/device-voice";
import { cn } from "@/lib/utils";

export interface ShadowingStudioProps {
  segments: MediaTranscriptSegmentDto[];
  mediaTitle: string;
  accent?: "US" | "UK";
}

const SPEED_OPTIONS = [
  { value: 0.75, label: "0.75x" },
  { value: 0.9, label: "0.9x" },
  { value: 1.0, label: "1.0x" },
  { value: 1.15, label: "1.15x" },
] as const;

type PlaybackSpeed = (typeof SPEED_OPTIONS)[number]["value"];

type PlaybackPhase =
  | "idle"
  | "playing_native"
  | "playing_mine"
  | "comparing_native"
  | "comparing_mine";

interface RecordedTake {
  blobUrl: string;
  base64: string;
  mimeType: string;
  durationSec: number;
}

const WAVEFORM_BAR_COUNT = 18;
const IDLE_WAVEFORM = Array.from({ length: WAVEFORM_BAR_COUNT }, (_, idx) => {
  const wave = Math.sin((idx / WAVEFORM_BAR_COUNT) * Math.PI);
  return 0.22 + wave * 0.28;
});

function formatTimestamp(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function pickSupportedRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/ogg",
  ];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime));
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Could not encode audio recording."));
        return;
      }
      const commaIdx = reader.result.indexOf(",");
      const base64 =
        commaIdx >= 0 ? reader.result.slice(commaIdx + 1) : reader.result;
      resolve(base64);
    };
    reader.onerror = () => {
      reject(new Error("Failed to read recorded audio."));
    };
    reader.readAsDataURL(blob);
  });
}

function getScoreTone(score: number): {
  strokeClass: string;
  badgeVariant: "success" | "primary" | "accent";
  label: string;
} {
  if (score >= 85) {
    return {
      strokeClass: "text-success",
      badgeVariant: "success",
      label: "Native Flow",
    };
  }
  if (score >= 70) {
    return {
      strokeClass: "text-primary",
      badgeVariant: "primary",
      label: "Strong Rhythm",
    };
  }
  return {
    strokeClass: "text-accent",
    badgeVariant: "accent",
    label: "Keep Refining",
  };
}

function ScoreRing({
  score,
  reducedMotion,
}: {
  score: number;
  reducedMotion: boolean;
}) {
  const clamped = Math.min(100, Math.max(0, Math.round(score)));
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference - (clamped / 100) * circumference;
  const tone = getScoreTone(clamped);

  return (
    <div className="flex flex-col items-center gap-2 shrink-0">
      <div className="relative flex size-24 items-center justify-center">
        <svg
          viewBox="0 0 88 88"
          className="size-24 -rotate-90"
          role="img"
          aria-label={`Pronunciation score ${clamped} out of 100`}
        >
          <circle
            cx="44"
            cy="44"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="7"
            className="text-surface-muted"
          />
          <motion.circle
            cx="44"
            cy="44"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{
              strokeDashoffset: reducedMotion ? targetOffset : circumference,
            }}
            animate={{ strokeDashoffset: targetOffset }}
            transition={{
              duration: reducedMotion ? 0 : 0.6,
              ease: "easeOut",
            }}
            className={tone.strokeClass}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-2xl font-bold leading-none text-ink">
            {clamped}
          </span>
          <span className="text-[11px] font-medium text-ink-muted">/100</span>
        </div>
      </div>
      <Badge variant={tone.badgeVariant}>{tone.label}</Badge>
    </div>
  );
}

/**
 * Interactive Shadowing Studio providing A-B segment looping, speed control,
 * native TTS vs user voice recording comparison, and Egyptian Arabic AI coaching.
 */
export function ShadowingStudio({
  segments,
  mediaTitle,
  accent = "US",
}: ShadowingStudioProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());

  const [activeIndex, setActiveIndex] = React.useState(0);
  const [accentOverride, setAccentOverride] = React.useState<
    "US" | "UK" | null
  >(null);
  const [speed, setSpeed] = React.useState<PlaybackSpeed>(1.0);
  const [loopEnabled, setLoopEnabled] = React.useState(true);
  const [showArabicMeaning, setShowArabicMeaning] = React.useState(true);
  const [playbackPhase, setPlaybackPhase] =
    React.useState<PlaybackPhase>("idle");

  // Recording state
  const [isRecording, setIsRecording] = React.useState(false);
  const [recordingSeconds, setRecordingSeconds] = React.useState(0);
  const [waveformLevels, setWaveformLevels] =
    React.useState<number[]>(IDLE_WAVEFORM);
  const [micError, setMicError] = React.useState<string | null>(null);
  const [recordingsBySegment, setRecordingsBySegment] = React.useState<
    Record<string, RecordedTake>
  >({});

  // Evaluation state
  const [evaluating, setEvaluating] = React.useState(false);
  const [evalError, setEvalError] = React.useState<string | null>(null);
  const [evaluationsBySegment, setEvaluationsBySegment] = React.useState<
    Record<string, ShadowingEvaluationResult>
  >({});

  // Mutable runtime refs (never read during render)
  const activeAccent: "US" | "UK" = accentOverride ?? accent;
  const safeIndex =
    segments.length > 0
      ? Math.min(Math.max(0, activeIndex), segments.length - 1)
      : 0;
  const activeSegment = segments[safeIndex] ?? null;
  const activeRecording = activeSegment
    ? recordingsBySegment[activeSegment.id]
    : undefined;
  const activeEvaluation = activeSegment
    ? evaluationsBySegment[activeSegment.id]
    : undefined;

  const speedRef = React.useRef<PlaybackSpeed>(speed);
  const loopEnabledRef = React.useRef<boolean>(loopEnabled);
  const playbackSessionRef = React.useRef(0);
  const activeAudioRef = React.useRef<HTMLAudioElement | null>(null);
  const loopTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const recordedUrlsRef = React.useRef<Set<string>>(new Set());

  // Recorder refs
  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const mediaStreamRef = React.useRef<MediaStream | null>(null);
  const audioContextRef = React.useRef<AudioContext | null>(null);
  const analyserRafRef = React.useRef<number | null>(null);
  const recordingTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(
    null,
  );
  const recordingChunksRef = React.useRef<BlobPart[]>([]);
  const recordingStartAtRef = React.useRef<number>(0);
  /** Goes up on leaving a line or the page, so a microphone allowed after that is closed at once. */
  const recordingEpochRef = React.useRef(0);

  React.useEffect(() => {
    speedRef.current = speed;
    if (activeAudioRef.current) {
      activeAudioRef.current.playbackRate = speed;
    }
  }, [speed]);

  React.useEffect(() => {
    loopEnabledRef.current = loopEnabled;
  }, [loopEnabled]);

  const stopAllPlayback = React.useCallback(() => {
    playbackSessionRef.current += 1;

    if (loopTimeoutRef.current) {
      clearTimeout(loopTimeoutRef.current);
      loopTimeoutRef.current = null;
    }

    if (activeAudioRef.current) {
      activeAudioRef.current.onended = null;
      activeAudioRef.current.onerror = null;
      activeAudioRef.current.pause();
      activeAudioRef.current.src = "";
      activeAudioRef.current = null;
    }

    stopSpeaking();

    setPlaybackPhase("idle");
  }, []);

  const cleanupRecordingHardware = React.useCallback(() => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (analyserRafRef.current !== null) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => undefined);
      audioContextRef.current = null;
    }
    setWaveformLevels(IDLE_WAVEFORM);
  }, []);

  // Unmount cleanup for playback, mic tracks, and object URLs
  React.useEffect(() => {
    const recordedUrls = recordedUrlsRef.current;

    return () => {
      recordingEpochRef.current += 1;
      stopAllPlayback();
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      }
      cleanupRecordingHardware();

      for (const url of recordedUrls) {
        URL.revokeObjectURL(url);
      }
      recordedUrls.clear();
    };
  }, [cleanupRecordingHardware, stopAllPlayback]);

  const waitBeat = React.useCallback(
    (ms: number, sessionId: number): Promise<boolean> => {
      return new Promise((resolve) => {
        loopTimeoutRef.current = setTimeout(() => {
          loopTimeoutRef.current = null;
          resolve(sessionId === playbackSessionRef.current);
        }, ms);
      });
    },
    [],
  );

  const playUrlOnce = React.useCallback(
    (
      url: string,
      rate: number,
      sessionId: number,
    ): Promise<"ended" | "stopped"> => {
      return new Promise((resolve, reject) => {
        if (sessionId !== playbackSessionRef.current) {
          resolve("stopped");
          return;
        }

        const audio = new Audio(url);
        audio.playbackRate = rate;
        activeAudioRef.current = audio;

        const finish = (outcome: "ended" | "stopped") => {
          if (activeAudioRef.current === audio) {
            activeAudioRef.current = null;
          }
          audio.onended = null;
          audio.onerror = null;
          resolve(outcome);
        };

        audio.onended = () => {
          finish(
            sessionId === playbackSessionRef.current ? "ended" : "stopped",
          );
        };

        audio.onerror = () => {
          if (activeAudioRef.current === audio) {
            activeAudioRef.current = null;
          }
          reject(new Error("Audio playback failed."));
        };

        audio.play().catch((err) => {
          if (activeAudioRef.current === audio) {
            activeAudioRef.current = null;
          }
          reject(err instanceof Error ? err : new Error("Audio play error."));
        });
      });
    },
    [],
  );

  const playNativeSegmentOnce = React.useCallback(
    (
      text: string,
      targetAccent: "US" | "UK",
      sessionId: number,
      phaseWhenPlaying: PlaybackPhase,
    ): Promise<"ended" | "stopped"> => {
      const cleanText = text.trim();
      if (!cleanText || sessionId !== playbackSessionRef.current) {
        return Promise.resolve("stopped");
      }
      return new Promise((resolve, reject) => {
        const started = speak(cleanText, {
          accent: targetAccent,
          rate: speedRef.current,
          onDone: (outcome) => {
            if (outcome === "failed") reject(new Error("Speech synthesis failed."));
            else resolve(outcome);
          },
        });
        if (started) setPlaybackPhase(phaseWhenPlaying);
        else reject(new Error("Speech synthesis is unavailable."));
      });
    },
    [],
  );

  const handleToggleNativePlayback = async () => {
    if (!activeSegment) return;

    if (playbackPhase === "playing_native") {
      stopAllPlayback();
      return;
    }

    takeSound(stopAllPlayback);
    stopAllPlayback();
    const sessionId = ++playbackSessionRef.current;

    try {
      while (sessionId === playbackSessionRef.current) {
        const outcome = await playNativeSegmentOnce(
          activeSegment.textEn,
          activeAccent,
          sessionId,
          "playing_native",
        );
        if (
          outcome !== "ended" ||
          sessionId !== playbackSessionRef.current ||
          !loopEnabledRef.current
        ) {
          break;
        }
        const shouldContinue = await waitBeat(380, sessionId);
        if (!shouldContinue) break;
      }
    } catch {
      if (sessionId === playbackSessionRef.current) {
        toast.error("Pronunciation audio is unavailable in this browser.");
      }
    } finally {
      if (sessionId === playbackSessionRef.current) {
        setPlaybackPhase("idle");
      }
    }
  };

  const handlePlayMine = async () => {
    if (!activeRecording) return;
    if (playbackPhase === "playing_mine") {
      stopAllPlayback();
      return;
    }
    takeSound(stopAllPlayback);
    stopAllPlayback();
    const sessionId = ++playbackSessionRef.current;
    setPlaybackPhase("playing_mine");
    try {
      await playUrlOnce(activeRecording.blobUrl, 1.0, sessionId);
    } catch {
      if (sessionId === playbackSessionRef.current) {
        toast.error("Could not play back your recording.");
      }
    } finally {
      if (sessionId === playbackSessionRef.current) {
        setPlaybackPhase("idle");
      }
    }
  };

  const handleCompareBackToBack = async () => {
    if (!activeSegment || !activeRecording) return;

    if (
      playbackPhase === "comparing_native" ||
      playbackPhase === "comparing_mine"
    ) {
      stopAllPlayback();
      return;
    }

    takeSound(stopAllPlayback);
    stopAllPlayback();
    const sessionId = ++playbackSessionRef.current;
    setPlaybackPhase("comparing_native");

    try {
      const nativeOutcome = await playNativeSegmentOnce(
        activeSegment.textEn,
        activeAccent,
        sessionId,
        "comparing_native",
      );
      if (nativeOutcome !== "ended" || sessionId !== playbackSessionRef.current) {
        return;
      }

      const proceed = await waitBeat(360, sessionId);
      if (!proceed || sessionId !== playbackSessionRef.current) {
        return;
      }

      setPlaybackPhase("comparing_mine");
      await playUrlOnce(activeRecording.blobUrl, 1.0, sessionId);
    } catch {
      if (sessionId === playbackSessionRef.current) {
        toast.error("Back-to-back audio comparison failed on this device.");
      }
    } finally {
      if (sessionId === playbackSessionRef.current) {
        setPlaybackPhase("idle");
      }
    }
  };

  const handleSelectSegment = (nextIndex: number) => {
    if (nextIndex < 0 || nextIndex >= segments.length) return;
    stopAllPlayback();
    if (nextIndex !== activeIndex) recordingEpochRef.current += 1;
    if (isRecording) {
      stopRecording();
    }
    setEvalError(null);
    setMicError(null);
    setActiveIndex(nextIndex);
  };

  const stopRecording = React.useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    } else {
      cleanupRecordingHardware();
      setIsRecording(false);
    }
  }, [cleanupRecordingHardware]);

  const startRecording = async () => {
    if (!activeSegment) return;
    takeSound(stopAllPlayback);
    stopAllPlayback();
    setMicError(null);
    setEvalError(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicError(
        "Microphone recording is not supported in this browser. You can still analyze the sentence tips below.",
      );
      return;
    }

    const segmentId = activeSegment.id;
    const epoch = ++recordingEpochRef.current;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (recordingEpochRef.current !== epoch) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      mediaStreamRef.current = stream;
      recordingChunksRef.current = [];
      recordingStartAtRef.current = Date.now();

      const preferredMime = pickSupportedRecorderMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          recordingChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        cleanupRecordingHardware();
        setIsRecording(false);
        setMicError("Recording encountered a microphone error.");
      };

      recorder.onstop = async () => {
        const elapsedSec = Math.max(
          1,
          Math.round((Date.now() - recordingStartAtRef.current) / 1000),
        );
        const actualMime =
          recorder.mimeType || preferredMime || "audio/webm";
        const recordedBlob = new Blob(recordingChunksRef.current, {
          type: actualMime,
        });

        cleanupRecordingHardware();
        setIsRecording(false);

        if (recordedBlob.size === 0) {
          setMicError("No audio captured — try speaking closer to the mic.");
          return;
        }

        const blobUrl = URL.createObjectURL(recordedBlob);
        recordedUrlsRef.current.add(blobUrl);

        try {
          const base64 = await blobToBase64(recordedBlob);
          setRecordingsBySegment((prev) => {
            const oldTake = prev[segmentId];
            if (oldTake) {
              URL.revokeObjectURL(oldTake.blobUrl);
              recordedUrlsRef.current.delete(oldTake.blobUrl);
            }
            return {
              ...prev,
              [segmentId]: {
                blobUrl,
                base64,
                mimeType: actualMime,
                durationSec: elapsedSec,
              },
            };
          });
        } catch {
          URL.revokeObjectURL(blobUrl);
          recordedUrlsRef.current.delete(blobUrl);
          setMicError("Could not process recorded audio.");
        }
      };

      setRecordingSeconds(0);
      setIsRecording(true);
      recorder.start(200);

      recordingTimerRef.current = setInterval(() => {
        const elapsed = Math.floor(
          (Date.now() - recordingStartAtRef.current) / 1000,
        );
        setRecordingSeconds(elapsed);
      }, 250);

      // Live audio amplitude meter via Web Audio API when available
      if (!prefersReducedMotion && typeof AudioContext !== "undefined") {
        try {
          const ctx = new AudioContext();
          audioContextRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          let lastPaint = 0;
          const tickWaveform = (ts: number) => {
            if (!mediaStreamRef.current) return;
            if (ts - lastPaint >= 75) {
              lastPaint = ts;
              analyser.getByteFrequencyData(dataArray);
              const bars = Array.from(
                { length: WAVEFORM_BAR_COUNT },
                (_, idx) => {
                  const bin = dataArray[idx % dataArray.length] ?? 0;
                  return Math.min(1, Math.max(0.18, bin / 180));
                },
              );
              setWaveformLevels(bars);
            }
            analyserRafRef.current = requestAnimationFrame(tickWaveform);
          };
          analyserRafRef.current = requestAnimationFrame(tickWaveform);
        } catch {
          // Graceful visual fallback handled by animated status bars below
        }
      }
    } catch (error) {
      if (recordingEpochRef.current !== epoch) return;
      cleanupRecordingHardware();
      setIsRecording(false);
      if (
        error instanceof DOMException &&
        (error.name === "NotAllowedError" ||
          error.name === "PermissionDeniedError")
      ) {
        setMicError(
          "Microphone permission was denied. Allow mic access in your browser settings to record.",
        );
      } else {
        setMicError("Could not access microphone on this device.");
      }
    }
  };

  const handleClearRecording = () => {
    if (!activeSegment) return;
    stopAllPlayback();
    setRecordingsBySegment((prev) => {
      const existing = prev[activeSegment.id];
      if (!existing) return prev;
      URL.revokeObjectURL(existing.blobUrl);
      recordedUrlsRef.current.delete(existing.blobUrl);
      const next = { ...prev };
      delete next[activeSegment.id];
      return next;
    });
  };

  const handleEvaluatePronunciation = async (useRecordedAudio: boolean) => {
    if (!activeSegment || evaluating) return;
    const recording = recordingsBySegment[activeSegment.id];
    if (useRecordedAudio && !recording) {
      toast.error("Record your voice first, or analyze sentence tips.");
      return;
    }

    setEvaluating(true);
    setEvalError(null);

    try {
      const response = await fetch("/api/shadowing/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetText: activeSegment.textEn,
          accent: activeAccent,
          ...(useRecordedAudio && recording
            ? {
                audioBase64: recording.base64,
                mimeType: recording.mimeType,
              }
            : {}),
        }),
      });

      if (!response.ok) {
        const errBody = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          errBody?.error || "Could not evaluate shadowing attempt right now.",
        );
      }

      const result = (await response.json()) as ShadowingEvaluationResult;
      setEvaluationsBySegment((prev) => ({
        ...prev,
        [activeSegment.id]: result,
      }));
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Network error while contacting AI Pronunciation Coach.";
      setEvalError(message);
      toast.error(message);
    } finally {
      setEvaluating(false);
    }
  };

  if (segments.length === 0 || !activeSegment) {
    return (
      <Card>
        <CardHeader>
          <Badge variant="primary" className="w-fit">
            Shadowing Studio
          </Badge>
          <CardTitle>{mediaTitle}</CardTitle>
          <CardDescription>
            No transcript segments are ready for shadowing yet.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ArText as="p" className="text-sm text-ink-muted">
            مفيش مقاطع نص متاحة للتدريب دلوقتي. اختار فيديو أو بودكاست فيه نص
            متقسم لجمل عشان تبدأ تمرين الـ Shadowing.
          </ArText>
        </CardContent>
      </Card>
    );
  }

  const isNativePlaying = playbackPhase === "playing_native";
  const isComparing =
    playbackPhase === "comparing_native" || playbackPhase === "comparing_mine";

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardContent className="flex flex-col gap-5 p-4 sm:p-6">
          {/* Which line, and whose accent */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                disabled={safeIndex === 0}
                onClick={() => handleSelectSegment(safeIndex - 1)}
                aria-label="Previous line"
              >
                <ChevronLeft className="size-5" aria-hidden="true" />
              </Button>
              <span className="min-w-20 text-center text-sm font-semibold text-ink" aria-live="polite">
                Line {safeIndex + 1} of {segments.length}
              </span>
              <Button
                variant="ghost"
                size="icon"
                disabled={safeIndex >= segments.length - 1}
                onClick={() => handleSelectSegment(safeIndex + 1)}
                aria-label="Next line"
              >
                <ChevronRight className="size-5" aria-hidden="true" />
              </Button>
            </div>

            <div
              className="inline-flex items-center rounded-full border border-border bg-surface-muted p-0.5"
              role="group"
              aria-label="Accent"
            >
              {(["US", "UK"] as const).map((option) => {
                const selected = activeAccent === option;
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      stopAllPlayback();
                      setAccentOverride(option);
                    }}
                    className={cn(
                      "min-h-11 min-w-11 cursor-pointer rounded-full px-3 text-xs font-semibold transition-colors",
                      selected
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-ink-muted hover:text-ink",
                    )}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          </div>

          {/* One mark per line: green was checked, amber has a recording */}
          <div className="flex gap-1" aria-hidden="true">
            {segments.map((seg, idx) => (
              <span
                key={seg.id}
                className={cn(
                  "h-1.5 flex-1 rounded-full",
                  idx === safeIndex
                    ? "bg-primary"
                    : evaluationsBySegment[seg.id]
                      ? "bg-success"
                      : recordingsBySegment[seg.id]
                        ? "bg-accent"
                        : "bg-surface-muted",
                )}
              />
            ))}
          </div>

          <div className="space-y-1">
            <EnText as="div" className="pb-2">
              <InteractiveText
                text={activeSegment.textEn}
                sourceType="shadowing"
                className="text-xl font-semibold leading-relaxed sm:text-2xl"
              />
            </EnText>
            {activeSegment.translationAr ? (
              <>
                {showArabicMeaning ? (
                  <ArText as="p" className="text-sm text-ink-muted">
                    {activeSegment.translationAr}
                  </ArText>
                ) : null}
                <button
                  type="button"
                  onClick={() => setShowArabicMeaning((prev) => !prev)}
                  className="-ml-2 min-h-11 cursor-pointer rounded-lg px-2 text-xs font-medium text-primary hover:bg-primary-soft"
                >
                  {showArabicMeaning ? "Hide meaning" : "Show meaning"}
                </button>
              </>
            ) : null}
          </div>

          {/* 1. Hear it */}
          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex gap-2">
              <Button
                variant={isNativePlaying ? "danger" : "primary"}
                size="lg"
                onClick={() => void handleToggleNativePlayback()}
                className="flex-1"
              >
                {isNativePlaying ? (
                  <Square className="size-4 fill-current" aria-hidden="true" />
                ) : (
                  <Volume2 className="size-5" aria-hidden="true" />
                )}
                {isNativePlaying ? "Stop" : "Hear the line"}
              </Button>
              <button
                type="button"
                aria-pressed={loopEnabled}
                onClick={() => setLoopEnabled((prev) => !prev)}
                className={cn(
                  "inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors",
                  loopEnabled
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-border bg-surface-muted text-ink-muted hover:text-ink",
                )}
              >
                <Repeat className="size-4" aria-hidden="true" />
                Repeat
              </button>
            </div>
            <div className="flex gap-1.5" role="group" aria-label="Speed">
              {SPEED_OPTIONS.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  aria-pressed={speed === opt.value}
                  onClick={() => setSpeed(opt.value)}
                  className={cn(
                    "min-h-11 flex-1 cursor-pointer rounded-full border font-mono text-xs font-medium transition-colors",
                    speed === opt.value
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border bg-surface-muted text-ink-muted hover:text-ink",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Say it */}
          <div className="flex flex-col items-center gap-3 border-t border-border pt-5">
            {micError ? (
              <div
                role="alert"
                className="flex w-full items-start gap-2.5 rounded-xl border border-danger/35 bg-danger-soft/70 p-3.5 text-sm text-danger"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <div className="flex flex-col gap-1">
                  <span>{micError}</span>
                  <ArText className="text-xs">
                    تقدر برضه تضغط على &quot;Tips for this line&quot; تحت عشان تعرف أهم مخارج الحروف
                    والدمج فيها.
                  </ArText>
                </div>
              </div>
            ) : null}

            {isRecording ? (
              <div className="flex h-14 items-center justify-center gap-1.5" aria-hidden="true">
                {waveformLevels.map((level, idx) => (
                  <motion.span
                    key={idx}
                    className="w-1.5 rounded-full bg-danger"
                    initial={false}
                    animate={
                      prefersReducedMotion
                        ? { height: 22, opacity: 0.85 }
                        : { height: Math.round(12 + level * 40), opacity: 0.7 + level * 0.3 }
                    }
                    transition={
                      prefersReducedMotion ? { duration: 0 } : { duration: 0.14, ease: "easeOut" }
                    }
                  />
                ))}
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => (isRecording ? stopRecording() : void startRecording())}
              className="group flex cursor-pointer flex-col items-center gap-2 text-sm font-semibold text-ink"
            >
              <span
                className={cn(
                  "flex size-16 items-center justify-center rounded-full shadow-md transition-colors",
                  isRecording
                    ? "bg-danger text-white"
                    : activeRecording
                      ? "border border-border-strong bg-surface text-ink group-hover:bg-surface-muted"
                      : "bg-primary text-primary-foreground group-hover:bg-primary-hover",
                )}
              >
                {isRecording ? (
                  <Square className="size-6 fill-current" aria-hidden="true" />
                ) : (
                  <Mic className="size-7" aria-hidden="true" />
                )}
              </span>
              {isRecording
                ? `Stop (${formatTimestamp(recordingSeconds)})`
                : activeRecording
                  ? "Record again"
                  : "Now say it yourself"}
            </button>

            {/* 3. Compare */}
            {activeRecording && !isRecording ? (
              <div className="w-full space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant={playbackPhase === "playing_mine" ? "danger" : "secondary"}
                    onClick={() => void handlePlayMine()}
                  >
                    <Play className="size-4" aria-hidden="true" />
                    {playbackPhase === "playing_mine" ? "Stop" : `My voice (${activeRecording.durationSec}s)`}
                  </Button>
                  <Button
                    variant={isComparing ? "danger" : "secondary"}
                    onClick={() => void handleCompareBackToBack()}
                  >
                    <ArrowLeftRight className="size-4" aria-hidden="true" />
                    {playbackPhase === "comparing_native"
                      ? "Stop (1/2)"
                      : playbackPhase === "comparing_mine"
                        ? "Stop (2/2)"
                        : "Compare both"}
                  </Button>
                </div>
                <Button
                  size="lg"
                  className="w-full"
                  disabled={evaluating}
                  onClick={() => void handleEvaluatePronunciation(true)}
                >
                  {evaluating ? (
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  ) : (
                    <Sparkles className="size-4" aria-hidden="true" />
                  )}
                  {evaluating ? "Checking…" : "Check my pronunciation"}
                </Button>
                <Button variant="ghost" size="sm" className="w-full" onClick={handleClearRecording}>
                  <RotateCcw className="size-4" aria-hidden="true" />
                  Delete recording
                </Button>
              </div>
            ) : null}

            {!activeRecording && !isRecording ? (
              <Button
                variant="ghost"
                disabled={evaluating}
                onClick={() => void handleEvaluatePronunciation(false)}
              >
                {evaluating ? (
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                ) : (
                  <Sparkles className="size-4" aria-hidden="true" />
                )}
                Tips for this line
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Evaluation Error */}
      {evalError ? (
        <Card className="border-danger/30 bg-danger-soft/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-danger">{evalError}</p>
            <Button
              variant="outline"
              size="md"
              onClick={() =>
                void handleEvaluatePronunciation(Boolean(activeRecording))
              }
            >
              Retry
            </Button>
          </div>
        </Card>
      ) : null}

      {/* AI Pronunciation & Rhythm Coach Feedback Card */}
      {activeEvaluation ? (
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.25 }}
        >
          <Card className="border-primary/25">
            <CardHeader>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-1.5">
                  <Badge variant="primary" className="w-fit">
                    <Sparkles className="size-3.5" aria-hidden="true" />
                    AI Pronunciation & Rhythm Coach
                  </Badge>
                  <CardTitle className="text-xl">
                    Egyptian Arabic Coaching Breakdown
                  </CardTitle>
                  <ArText as="p" className="text-sm text-ink-muted">
                    ملخص نطقك والإيقاع والربط في الجملة دي، مع الكلمات اللي
                    محتاجة تركيز.
                  </ArText>
                </div>

                <ScoreRing
                  score={activeEvaluation.score}
                  reducedMotion={prefersReducedMotion}
                />
              </div>
            </CardHeader>

            <CardContent className="flex flex-col gap-4">
              {/* 3 Pillars of Rhythm: Stress, Connected Speech, Intonation */}
              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded-xl border border-border bg-surface-muted/60 p-4">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-primary">
                    Word & Sentence Stress
                  </h3>
                  <ArText as="p" className="text-sm text-ink">
                    {activeEvaluation.stressFeedbackAr}
                  </ArText>
                </div>

                <div className="rounded-xl border border-border bg-surface-muted/60 p-4">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-primary">
                    Connected Speech & Linking
                  </h3>
                  <ArText as="p" className="text-sm text-ink">
                    {activeEvaluation.connectedSpeechFeedbackAr}
                  </ArText>
                </div>

                <div className="rounded-xl border border-border bg-surface-muted/60 p-4">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-primary">
                    Intonation & Pitch
                  </h3>
                  <ArText as="p" className="text-sm text-ink">
                    {activeEvaluation.intonationFeedbackAr}
                  </ArText>
                </div>
              </div>

              {/* Mispronounced / Key Focus Words with IPA & Audio */}
              {activeEvaluation.mispronouncedWords.length > 0 ? (
                <div className="flex flex-col gap-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Focus Words & IPA Tips
                  </h3>
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {activeEvaluation.mispronouncedWords.map((item) => (
                      <div
                        key={`${item.word}-${item.targetIpa}`}
                        className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-surface p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <EnText className="text-base font-semibold text-ink">
                              {item.word}
                            </EnText>
                            <Badge variant="mono">
                              <EnText>{item.targetIpa}</EnText>
                            </Badge>
                          </div>
                          <AudioButton
                            text={item.word}
                            accent={activeAccent}
                            size="sm"
                            label="Hear"
                          />
                        </div>
                        <ArText as="p" className="text-sm text-ink-muted">
                          {item.tipAr}
                        </ArText>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Detected Weak Sound Tracker Banner */}
              {activeEvaluation.detectedWeakSound ? (
                <div className="rounded-xl border border-accent/35 bg-accent-soft/65 p-4">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    <Badge variant="accent">Weak Sound Logged</Badge>
                    <Badge variant="mono">
                      <EnText>
                        {activeEvaluation.detectedWeakSound.phonemeOrPattern}
                      </EnText>
                    </Badge>
                    <span className="text-xs text-ink-muted">
                      Example:{" "}
                      <EnText className="font-semibold text-ink">
                        {activeEvaluation.detectedWeakSound.exampleWord}
                      </EnText>
                    </span>
                  </div>
                  <ArText as="p" className="text-sm text-ink">
                    {activeEvaluation.detectedWeakSound.tipAr}
                  </ArText>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </motion.div>
      ) : null}
    </div>
  );
}
