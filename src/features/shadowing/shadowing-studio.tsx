"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertCircle,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Loader2,
  Mic,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
  Waves,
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
  | "loading_native"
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
  const fetchAbortRef = React.useRef<AbortController | null>(null);
  const loopTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const ttsUrlCacheRef = React.useRef<Map<string, string>>(new Map());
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

    fetchAbortRef.current?.abort();
    fetchAbortRef.current = null;

    if (activeAudioRef.current) {
      activeAudioRef.current.onended = null;
      activeAudioRef.current.onerror = null;
      activeAudioRef.current.pause();
      activeAudioRef.current.src = "";
      activeAudioRef.current = null;
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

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
    const ttsCache = ttsUrlCacheRef.current;
    const recordedUrls = recordedUrlsRef.current;

    return () => {
      stopAllPlayback();
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      }
      cleanupRecordingHardware();

      for (const url of ttsCache.values()) {
        URL.revokeObjectURL(url);
      }
      ttsCache.clear();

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

  const speakWithSynthesisOnce = React.useCallback(
    (
      text: string,
      targetAccent: "US" | "UK",
      rate: number,
      sessionId: number,
    ): Promise<"ended" | "stopped"> => {
      return new Promise((resolve, reject) => {
        if (
          typeof window === "undefined" ||
          !("speechSynthesis" in window)
        ) {
          reject(new Error("Web Speech synthesis is unavailable."));
          return;
        }
        if (sessionId !== playbackSessionRef.current) {
          resolve("stopped");
          return;
        }

        const synth = window.speechSynthesis;
        synth.cancel();

        const utterance = new SpeechSynthesisUtterance(text);
        const langCode = targetAccent === "UK" ? "en-GB" : "en-US";
        utterance.lang = langCode;
        utterance.rate = rate;

        const voices = synth.getVoices();
        const preferredVoice =
          voices.find((v) =>
            v.lang.toLowerCase().startsWith(langCode.toLowerCase()),
          ) ?? voices.find((v) => v.lang.toLowerCase().startsWith("en"));
        if (preferredVoice) {
          utterance.voice = preferredVoice;
        }

        utterance.onend = () => {
          resolve(
            sessionId === playbackSessionRef.current ? "ended" : "stopped",
          );
        };
        utterance.onerror = () => {
          if (sessionId !== playbackSessionRef.current) {
            resolve("stopped");
          } else {
            reject(new Error("Speech synthesis failed."));
          }
        };

        synth.speak(utterance);
      });
    },
    [],
  );

  const fetchOrGetCachedTtsUrl = React.useCallback(
    async (
      text: string,
      targetAccent: "US" | "UK",
      sessionId: number,
    ): Promise<string> => {
      const cacheKey = `${targetAccent}::${text}`;
      const cachedUrl = ttsUrlCacheRef.current.get(cacheKey);
      if (cachedUrl) {
        return cachedUrl;
      }

      const controller = new AbortController();
      fetchAbortRef.current = controller;

      const response = await fetch(
        `/api/tts?text=${encodeURIComponent(text)}&accent=${encodeURIComponent(targetAccent)}`,
        { signal: controller.signal },
      );

      if (sessionId !== playbackSessionRef.current) {
        throw new DOMException("Aborted", "AbortError");
      }

      if (!response.ok) {
        throw new Error(`TTS HTTP ${response.status}`);
      }

      const contentType = response.headers.get("content-type") ?? "";
      if (contentType.includes("application/json")) {
        throw new Error("TTS returned fallback JSON.");
      }

      const blob = await response.blob();
      if (blob.size === 0) {
        throw new Error("Empty TTS payload.");
      }

      const objectUrl = URL.createObjectURL(blob);
      ttsUrlCacheRef.current.set(cacheKey, objectUrl);
      return objectUrl;
    },
    [],
  );

  const playNativeSegmentOnce = React.useCallback(
    async (
      text: string,
      targetAccent: "US" | "UK",
      sessionId: number,
      phaseWhenPlaying: PlaybackPhase,
    ): Promise<"ended" | "stopped"> => {
      const cleanText = text.trim();
      if (!cleanText) return "stopped";

      try {
        const url = await fetchOrGetCachedTtsUrl(
          cleanText,
          targetAccent,
          sessionId,
        );
        if (sessionId !== playbackSessionRef.current) {
          return "stopped";
        }
        setPlaybackPhase(phaseWhenPlaying);
        return await playUrlOnce(url, speedRef.current, sessionId);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return "stopped";
        }
        if (sessionId !== playbackSessionRef.current) {
          return "stopped";
        }
        setPlaybackPhase(phaseWhenPlaying);
        return await speakWithSynthesisOnce(
          cleanText,
          targetAccent,
          speedRef.current,
          sessionId,
        );
      }
    },
    [fetchOrGetCachedTtsUrl, playUrlOnce, speakWithSynthesisOnce],
  );

  const handleToggleNativePlayback = async () => {
    if (!activeSegment) return;

    if (
      playbackPhase === "loading_native" ||
      playbackPhase === "playing_native"
    ) {
      stopAllPlayback();
      return;
    }

    stopAllPlayback();
    const sessionId = ++playbackSessionRef.current;
    setPlaybackPhase("loading_native");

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

  const handlePlayNativeSingle = async () => {
    if (!activeSegment) return;
    if (playbackPhase === "playing_native") {
      stopAllPlayback();
      return;
    }
    stopAllPlayback();
    const sessionId = ++playbackSessionRef.current;
    setPlaybackPhase("loading_native");
    try {
      await playNativeSegmentOnce(
        activeSegment.textEn,
        activeAccent,
        sessionId,
        "playing_native",
      );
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

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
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

  const isNativePlaying =
    playbackPhase === "loading_native" || playbackPhase === "playing_native";
  const isComparing =
    playbackPhase === "comparing_native" || playbackPhase === "comparing_mine";

  return (
    <div className="flex flex-col gap-5">
      {/* Studio Header & Segment A-B Loop Navigation */}
      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="primary">
                <Headphones className="size-3.5" aria-hidden="true" />
                Shadowing Studio
              </Badge>
              <Badge variant="mono">
                {formatTimestamp(activeSegment.startSec)} –{" "}
                {formatTimestamp(activeSegment.endSec)}
              </Badge>
              <Badge variant="outline">
                Segment {safeIndex + 1} / {segments.length}
              </Badge>
            </div>

            {/* Accent Model Switcher (US / UK) */}
            <div
              className="inline-flex items-center rounded-full border border-border bg-surface-muted p-0.5"
              role="group"
              aria-label="Target native accent"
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
                      "min-h-11 cursor-pointer rounded-full px-3.5 text-xs font-semibold transition-colors",
                      selected
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-ink-muted hover:text-ink",
                    )}
                  >
                    {option} Accent
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <CardTitle className="text-xl">{mediaTitle}</CardTitle>
            <ArText as="p" className="text-sm text-ink-muted">
              اسمع الجملة على تكرار A–B، ظبّط السرعة، سجّل صوتك وقارنه بالنيتيف
              مباشرة.
            </ArText>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-5">
          {/* Segment Stepper & Quick Pills */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="md"
                  disabled={safeIndex === 0}
                  onClick={() => handleSelectSegment(safeIndex - 1)}
                  aria-label="Previous segment"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  Prev
                </Button>
                <Button
                  variant="outline"
                  size="md"
                  disabled={safeIndex >= segments.length - 1}
                  onClick={() => handleSelectSegment(safeIndex + 1)}
                  aria-label="Next segment"
                >
                  Next
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>

              <button
                type="button"
                aria-pressed={loopEnabled}
                onClick={() => setLoopEnabled((prev) => !prev)}
                className={cn(
                  "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors",
                  loopEnabled
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-border bg-surface-muted text-ink-muted hover:border-border-strong hover:text-ink",
                )}
              >
                <Repeat className="size-4" aria-hidden="true" />
                <span>A–B Loop: {loopEnabled ? "ON" : "OFF"}</span>
              </button>
            </div>

            {segments.length > 1 ? (
              <div
                className="flex items-center gap-1.5 overflow-x-auto pb-1"
                role="tablist"
                aria-label="Transcript segments"
              >
                {segments.map((seg, idx) => {
                  const isCurrent = idx === safeIndex;
                  const hasEval = Boolean(evaluationsBySegment[seg.id]);
                  const hasRec = Boolean(recordingsBySegment[seg.id]);
                  return (
                    <button
                      key={seg.id}
                      type="button"
                      role="tab"
                      aria-selected={isCurrent}
                      onClick={() => handleSelectSegment(idx)}
                      className={cn(
                        "inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors",
                        isCurrent
                          ? "border-primary bg-primary text-primary-foreground shadow-xs"
                          : "border-border bg-surface-muted text-ink-muted hover:border-border-strong hover:text-ink",
                      )}
                    >
                      <span>#{idx + 1}</span>
                      <span className="font-mono text-[11px] opacity-80">
                        {formatTimestamp(seg.startSec)}
                      </span>
                      {hasEval ? (
                        <span
                          className="size-2 rounded-full bg-success"
                          aria-label="Evaluated"
                        />
                      ) : hasRec ? (
                        <span
                          className="size-2 rounded-full bg-accent"
                          aria-label="Recorded"
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {/* Active Segment Interactive English Stage */}
          <div className="rounded-2xl border border-border bg-surface-elevated p-4 sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Tap any word for Egyptian Arabic meaning
              </span>
              {activeSegment.translationAr ? (
                <button
                  type="button"
                  onClick={() => setShowArabicMeaning((prev) => !prev)}
                  className="min-h-11 cursor-pointer rounded-lg px-2.5 text-xs font-medium text-primary hover:bg-primary-soft"
                >
                  {showArabicMeaning ? "Hide meaning" : "Show meaning"}
                </button>
              ) : null}
            </div>

            <EnText as="div">
              <InteractiveText
                text={activeSegment.textEn}
                sourceType="shadowing"
                className="text-lg font-medium leading-relaxed sm:text-xl"
              />
            </EnText>

            {activeSegment.translationAr && showArabicMeaning ? (
              <div className="mt-4 rounded-xl border border-border/80 bg-surface-muted/70 px-4 py-3">
                <ArText as="p" className="text-sm text-ink-muted">
                  {activeSegment.translationAr}
                </ArText>
              </div>
            ) : null}

            {activeSegment.vocabHighlights &&
            activeSegment.vocabHighlights.length > 0 ? (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-ink-muted">
                  Key phrases:
                </span>
                {activeSegment.vocabHighlights.map((phrase) => (
                  <Badge key={phrase} variant="accent">
                    <EnText>{phrase}</EnText>
                  </Badge>
                ))}
              </div>
            ) : null}
          </div>

          {/* Speed Control + Native Loop Playback */}
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface-muted/50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Playback speed"
            >
              <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Speed
              </span>
              {SPEED_OPTIONS.map((opt) => {
                const selected = speed === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setSpeed(opt.value)}
                    className={cn(
                      "min-h-11 min-w-14 cursor-pointer rounded-full border px-3.5 text-xs font-semibold transition-colors",
                      selected
                        ? "border-primary bg-primary text-primary-foreground shadow-xs"
                        : "border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <Button
              variant={isNativePlaying ? "danger" : "primary"}
              size="md"
              onClick={() => void handleToggleNativePlayback()}
              className="w-full sm:w-auto"
            >
              {playbackPhase === "loading_native" ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>Loading Native Audio...</span>
                </>
              ) : playbackPhase === "playing_native" ? (
                <>
                  <Pause className="size-4" aria-hidden="true" />
                  <span>Stop Native ({activeAccent})</span>
                </>
              ) : (
                <>
                  <Volume2 className="size-4" aria-hidden="true" />
                  <span>
                    {loopEnabled ? "Loop Native" : "Play Native"} ({activeAccent}
                    )
                  </span>
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Record & Compare Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge variant={isRecording ? "danger" : "accent"}>
                <Mic className="size-3.5" aria-hidden="true" />
                {isRecording ? "Recording Live" : "Record & Compare"}
              </Badge>
              {isRecording ? (
                <Badge variant="mono" className="border-danger/30 text-danger">
                  0:{recordingSeconds.toString().padStart(2, "0")}
                </Badge>
              ) : activeRecording ? (
                <Badge variant="success">
                  Take ready ({activeRecording.durationSec}s)
                </Badge>
              ) : null}
            </div>
            {isComparing ? (
              <Badge variant="primary">
                <Waves className="size-3.5" aria-hidden="true" />
                {playbackPhase === "comparing_native"
                  ? "Step 1/2: Playing Native..."
                  : "Step 2/2: Playing Yours..."}
              </Badge>
            ) : null}
          </div>

          <CardTitle className="mt-1">Mirror the Native Rhythm</CardTitle>
          <ArText as="p" className="text-sm text-ink-muted">
            سجّل نفسك وأنت بتكرر الجملة بنفس السرعة والنغمة، وبعدها شغّل صوتك ورا
            صوت النيتيف عشان تلقط الفرق بودانك.
          </ArText>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          {micError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-danger/35 bg-danger-soft/70 p-3.5 text-sm text-danger"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div className="flex flex-col gap-1">
                <span>{micError}</span>
                <ArText className="text-xs">
                  تقدر برضه تضغط على زرار تحليل الجملة تحت عشان تعرف أهم مخارج
                  الحروف والدمج فيها.
                </ArText>
              </div>
            </div>
          ) : null}

          {/* Animated Waveform Indicator while recording */}
          {isRecording ? (
            <div
              className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-danger/30 bg-danger-soft/35 p-5"
              aria-live="polite"
            >
              <div
                className="flex h-14 items-center justify-center gap-1.5"
                aria-hidden="true"
              >
                {waveformLevels.map((level, idx) => (
                  <motion.span
                    key={idx}
                    className="w-1.5 rounded-full bg-danger"
                    initial={false}
                    animate={
                      prefersReducedMotion
                        ? { height: 22, opacity: 0.85 }
                        : {
                            height: Math.round(12 + level * 40),
                            opacity: 0.7 + level * 0.3,
                          }
                    }
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { duration: 0.14, ease: "easeOut" }
                    }
                  />
                ))}
              </div>
              <p className="text-xs font-semibold text-danger">
                Listening... tap Stop when finished
              </p>
            </div>
          ) : null}

          {/* Primary Recording + Comparison Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            {isRecording ? (
              <Button
                variant="danger"
                size="md"
                onClick={stopRecording}
                className="w-full sm:w-auto"
              >
                <Square className="size-4 fill-current" aria-hidden="true" />
                <span>Stop Recording</span>
              </Button>
            ) : (
              <Button
                variant={activeRecording ? "outline" : "primary"}
                size="md"
                onClick={() => void startRecording()}
                className="w-full sm:w-auto"
              >
                <Mic className="size-4" aria-hidden="true" />
                <span>
                  {activeRecording ? "Re-record Voice" : "Record My Voice"}
                </span>
              </Button>
            )}

            {activeRecording && !isRecording ? (
              <>
                <Button
                  variant={
                    playbackPhase === "playing_native" ? "primary" : "secondary"
                  }
                  size="md"
                  onClick={() => void handlePlayNativeSingle()}
                >
                  <Volume2 className="size-4" aria-hidden="true" />
                  <span>
                    {playbackPhase === "playing_native"
                      ? "Stop Native"
                      : "Play Native"}
                  </span>
                </Button>

                <Button
                  variant={
                    playbackPhase === "playing_mine" ? "primary" : "secondary"
                  }
                  size="md"
                  onClick={() => void handlePlayMine()}
                >
                  <Play className="size-4" aria-hidden="true" />
                  <span>
                    {playbackPhase === "playing_mine"
                      ? "Stop Mine"
                      : "Play Mine"}
                  </span>
                </Button>

                <Button
                  variant={isComparing ? "danger" : "accent"}
                  size="md"
                  onClick={() => void handleCompareBackToBack()}
                >
                  <ArrowLeftRight className="size-4" aria-hidden="true" />
                  <span>
                    {isComparing ? "Stop Compare" : "Compare Back-to-Back"}
                  </span>
                </Button>

                <Button
                  variant="ghost"
                  size="md"
                  onClick={handleClearRecording}
                  aria-label="Clear recording"
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  <span>Clear</span>
                </Button>
              </>
            ) : null}
          </div>

          {/* Evaluate with AI Coach Trigger */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="primary"
                size="md"
                disabled={evaluating || isRecording || !activeRecording}
                onClick={() => void handleEvaluatePronunciation(true)}
              >
                {evaluating ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    <span>Evaluating Pronunciation...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="size-4" aria-hidden="true" />
                    <span>Evaluate My Pronunciation</span>
                  </>
                )}
              </Button>

              {!activeRecording ? (
                <Button
                  variant="soft"
                  size="md"
                  disabled={evaluating || isRecording}
                  onClick={() => void handleEvaluatePronunciation(false)}
                >
                  <Sparkles className="size-4" aria-hidden="true" />
                  <span>Analyze Sentence Tips</span>
                </Button>
              ) : null}
            </div>

            <ArText as="span" className="text-xs text-ink-muted">
              تقييم فوري للنبرة والربط ومخارج الحروف بالعامية المصرية
            </ArText>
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
