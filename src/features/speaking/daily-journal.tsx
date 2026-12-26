"use client";

import * as React from "react";
import {
  BookmarkPlus,
  Check,
  Clock,
  Keyboard,
  Loader2,
  Mic,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Square,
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
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import type { JournalEntryDto } from "@/lib/speaking/types";
import type { CaptureResponse } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

interface JournalPromptItem {
  promptEn: string;
  hintAr: string;
}

const DAILY_PROMPTS: JournalPromptItem[] = [
  {
    promptEn:
      "What technical challenge or decision did you deal with today, and how would you explain it to a teammate in 60 seconds?",
    hintAr:
      "احكي عن مشكلة شغل أو قرار اتعاملت معاه النهارده بالإنجليزي على طول من غير ما تترجم في دماغك.",
  },
  {
    promptEn:
      "Describe something you watched, read, or learned this week and why it caught your attention.",
    hintAr:
      "اوصف حاجة شفتها أو قريتها الأسبوع ده وليه شدّت انتباهك — ركّز إن الأفكار تجري ورا بعض.",
  },
  {
    promptEn:
      "If you had to give a quick status update about your week to an international manager, what would you say?",
    hintAr:
      "تخيّل إنك بتدي ملخص سريع عن أسبوعك لمدير أجنبي — اتكلم ببساطة وبجمل قصيرة واضحة.",
  },
  {
    promptEn:
      "What is one habit you are trying to build right now, and what makes it easy or hard?",
    hintAr:
      "اتكلم عن عادة بتحاول تبنيها اليومين دول وإيه اللي بيسهّلها أو بيصعّبها عليك.",
  },
];

const MOOD_OPTIONS = ["Focused", "Confident", "Rushed", "Reflective"] as const;
const SPRINT_DURATION_SECONDS = 60;

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function pickSupportedMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime));
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Failed to encode audio recording."));
    reader.readAsDataURL(blob);
  });
}

function formatTimer(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

function formatEntryDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Recent";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function DailyJournal() {
  const [entries, setEntries] = React.useState<JournalEntryDto[]>([]);
  const [loadingEntries, setLoadingEntries] = React.useState(true);
  const [entriesError, setEntriesError] = React.useState<string | null>(null);
  const [latestEntryId, setLatestEntryId] = React.useState<string | null>(null);

  // Prompt & Composer state
  const [promptIndex, setPromptIndex] = React.useState(0);
  const [inputMode, setInputMode] = React.useState<"text" | "voice">("text");
  const [entryText, setEntryText] = React.useState("");
  const [interimTranscript, setInterimTranscript] = React.useState("");
  const [mood, setMood] = React.useState<string>("Focused");
  const [submitting, setSubmitting] = React.useState(false);

  // 60-second sprint timer
  const [secondsLeft, setSecondsLeft] = React.useState(SPRINT_DURATION_SECONDS);
  const [timerStatus, setTimerStatus] = React.useState<
    "idle" | "running" | "paused" | "finished"
  >("idle");

  // Voice Note MediaRecorder + SpeechRecognition state
  const [isRecording, setIsRecording] = React.useState(false);
  const [recordedAudio, setRecordedAudio] = React.useState<{
    base64: string;
    mimeType: string;
    url: string;
  } | null>(null);
  const [isPlayingVoice, setIsPlayingVoice] = React.useState(false);
  const [voiceNoteHint, setVoiceNoteHint] = React.useState<string | null>(null);
  const speechSupported = React.useSyncExternalStore(
    () => () => {},
    () => Boolean(getSpeechRecognitionConstructor()),
    () => false,
  );

  // Vocab save tracking
  const [savingPhraseKey, setSavingPhraseKey] = React.useState<string | null>(
    null,
  );
  const [savedPhraseKeys, setSavedPhraseKeys] = React.useState<Set<string>>(
    () => new Set(),
  );

  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const mediaStreamRef = React.useRef<MediaStream | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);
  const speechRef = React.useRef<SpeechRecognitionInstance | null>(null);
  const playbackRef = React.useRef<HTMLAudioElement | null>(null);

  const activePrompt = DAILY_PROMPTS[promptIndex] ?? DAILY_PROMPTS[0];

  const fetchEntries = React.useCallback(async () => {
    const response = await fetch("/api/journal", { cache: "no-store" });
    const body = (await response.json().catch(() => null)) as {
      entries?: JournalEntryDto[];
      error?: string;
    } | null;

    if (!response.ok || !body?.entries) {
      throw new Error(body?.error ?? "Could not load journal entries.");
    }

    return body.entries;
  }, []);

  const loadEntries = React.useCallback(async () => {
    setLoadingEntries(true);
    setEntriesError(null);
    try {
      const items = await fetchEntries();
      setEntries(items);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to load journal entries.";
      setEntriesError(message);
    } finally {
      setLoadingEntries(false);
    }
  }, [fetchEntries]);

  React.useEffect(() => {
    let active = true;
    fetchEntries()
      .then((items) => {
        if (!active) return;
        setEntries(items);
        setEntriesError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message =
          err instanceof Error ? err.message : "Failed to load journal entries.";
        setEntriesError(message);
      })
      .finally(() => {
        if (active) setLoadingEntries(false);
      });
    return () => {
      active = false;
    };
  }, [fetchEntries]);

  // 60-second sprint countdown effect
  React.useEffect(() => {
    if (timerStatus !== "running") return;

    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerStatus("finished");
          toast.info("60-second sprint complete! Submit your thought for native feedback.");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [timerStatus]);

  const stopVoiceCapture = React.useCallback(() => {
    if (speechRef.current) {
      try {
        speechRef.current.stop();
      } catch {
        // Ignore if recognition already stopped.
      }
      speechRef.current = null;
    }
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore if recorder already stopped.
      }
    }
    mediaRecorderRef.current = null;
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    setInterimTranscript("");
    setIsRecording(false);
  }, []);

  const clearRecordedAudio = React.useCallback(() => {
    if (playbackRef.current) {
      playbackRef.current.pause();
      playbackRef.current = null;
    }
    setIsPlayingVoice(false);
    setRecordedAudio((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  React.useEffect(() => {
    return () => {
      stopVoiceCapture();
      if (playbackRef.current) {
        playbackRef.current.pause();
        playbackRef.current = null;
      }
      if (recordedAudio?.url) {
        URL.revokeObjectURL(recordedAudio.url);
      }
    };
  }, [recordedAudio?.url, stopVoiceCapture]);

  const handleStartTimer = () => {
    if (timerStatus === "finished" || secondsLeft === 0) {
      setSecondsLeft(SPRINT_DURATION_SECONDS);
    }
    setTimerStatus("running");
  };

  const handlePauseTimer = () => {
    setTimerStatus("paused");
  };

  const handleResetTimer = () => {
    setTimerStatus("idle");
    setSecondsLeft(SPRINT_DURATION_SECONDS);
  };

  const handleStartVoiceNote = async () => {
    setVoiceNoteHint(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setVoiceNoteHint(
        "Voice recording isn't supported in this browser — switch to Quick Text to type your 60s sprint.",
      );
      return;
    }

    clearRecordedAudio();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = pickSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const blobType = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: blobType });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          try {
            const base64 = await blobToBase64(blob);
            setRecordedAudio({ base64, mimeType: blobType, url });
          } catch {
            URL.revokeObjectURL(url);
          }
        }
        if (mediaStreamRef.current) {
          for (const track of mediaStreamRef.current.getTracks()) {
            track.stop();
          }
          mediaStreamRef.current = null;
        }
        setIsRecording(false);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);

      // Auto-start the 60s sprint timer if idle
      if (timerStatus === "idle" || timerStatus === "finished") {
        setSecondsLeft(SPRINT_DURATION_SECONDS);
        setTimerStatus("running");
      }

      // Attach Web Speech Recognition when supported for live English transcription
      const RecognitionCtor = getSpeechRecognitionConstructor();
      if (RecognitionCtor) {
        try {
          const recognition = new RecognitionCtor();
          recognition.continuous = true;
          recognition.interimResults = true;
          recognition.lang = "en-US";

          recognition.onresult = (event) => {
            let finalAdd = "";
            let interim = "";
            for (let i = event.resultIndex; i < event.results.length; i += 1) {
              const res = event.results[i];
              const chunk = res?.[0]?.transcript ?? "";
              if (res?.isFinal) {
                finalAdd += `${chunk} `;
              } else {
                interim += chunk;
              }
            }
            if (finalAdd.trim()) {
              setEntryText((prev) =>
                prev.trim()
                  ? `${prev.trim()} ${finalAdd.trim()}`
                  : finalAdd.trim(),
              );
            }
            setInterimTranscript(interim.trim());
          };

          recognition.onerror = () => {
            setInterimTranscript("");
          };

          recognition.onend = () => {
            setInterimTranscript("");
          };

          speechRef.current = recognition;
          recognition.start();
        } catch {
          // Audio recording still continues cleanly even if SpeechRecognition fails.
        }
      }
    } catch {
      stopVoiceCapture();
      setVoiceNoteHint(
        "Microphone permission was denied. You can still type directly in Quick Text mode.",
      );
    }
  };

  const handleStopVoiceNote = () => {
    stopVoiceCapture();
  };

  const handleToggleVoicePlayback = async () => {
    if (!recordedAudio?.url) return;
    if (isPlayingVoice && playbackRef.current) {
      playbackRef.current.pause();
      playbackRef.current.currentTime = 0;
      setIsPlayingVoice(false);
      return;
    }

    try {
      const audio = new Audio(recordedAudio.url);
      playbackRef.current = audio;
      audio.onended = () => setIsPlayingVoice(false);
      audio.onerror = () => {
        setIsPlayingVoice(false);
        toast.error("Could not play back your voice note.");
      };
      setIsPlayingVoice(true);
      await audio.play();
    } catch {
      setIsPlayingVoice(false);
      toast.error("Could not play back your voice note.");
    }
  };

  const handleSubmitJournal = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isRecording) {
      stopVoiceCapture();
    }

    const trimmedText = entryText.trim();
    if (trimmedText.length < 5 && !recordedAudio?.base64) {
      toast.info(
        "Write at least a short sentence (5+ characters) or record a voice note first.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entryText: trimmedText || undefined,
          promptEn: activePrompt.promptEn,
          mood,
          ...(recordedAudio
            ? {
                audioBase64: recordedAudio.base64,
                mimeType: recordedAudio.mimeType,
              }
            : {}),
        }),
      });

      const body = (await response.json().catch(() => null)) as {
        entry?: JournalEntryDto;
        error?: string;
      } | null;

      if (!response.ok || !body?.entry) {
        throw new Error(body?.error ?? "Could not submit your journal entry.");
      }

      setEntries((prev) => [body.entry!, ...prev]);
      setLatestEntryId(body.entry.id);
      setEntryText("");
      setInterimTranscript("");
      clearRecordedAudio();
      handleResetTimer();

      window.dispatchEvent(new CustomEvent("fluency:speaking-updated"));
      toast.success("عاش! Native rewrite and Egyptian coaching feedback ready.");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to save journal entry.";
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveTakeawayToFlashcards = async (params: {
    entryId: string;
    phrase: string;
    meaningAr: string;
    explanationAr: string;
    contextSentence: string;
  }) => {
    const key = `${params.entryId}::${params.phrase.toLowerCase()}`;
    setSavingPhraseKey(key);

    try {
      const response = await fetch("/api/vocab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          term: params.phrase,
          primaryMeaningAr: params.meaningAr,
          nuanceAr: params.explanationAr,
          contextSentence: params.contextSentence,
          sourceType: "journal",
          tags: ["daily-journal"],
        }),
      });

      const body = (await response.json().catch(() => null)) as
        | (Partial<CaptureResponse> & { error?: string })
        | null;

      if (!response.ok) {
        throw new Error(body?.error ?? "Could not save phrase to flashcards.");
      }

      setSavedPhraseKeys((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });

      toast.success(
        body?.toastMessage ??
          `Saved "${params.phrase}" to your FSRS flashcard deck!`,
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to save to flashcards.";
      toast.error(message);
    } finally {
      setSavingPhraseKey(null);
    }
  };

  const wordCount = React.useMemo(() => {
    const trimmed = entryText.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [entryText]);

  const featuredEntry = React.useMemo(() => {
    if (latestEntryId) {
      return entries.find((item) => item.id === latestEntryId) ?? entries[0] ?? null;
    }
    return entries[0] ?? null;
  }, [entries, latestEntryId]);

  const timelineEntries = React.useMemo(() => {
    if (!featuredEntry) return entries;
    return entries.filter((item) => item.id !== featuredEntry.id);
  }, [entries, featuredEntry]);

  return (
    <section aria-label="1-Minute Daily Journal" className="space-y-6">
      {/* Sprint Composer Card */}
      <Card className="border-border bg-surface">
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="primary">
                <Sparkles className="size-3.5" aria-hidden="true" />
                Stop Translating in Your Head
              </Badge>
              <Badge variant="outline">1-Minute Daily Journal</Badge>
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                setPromptIndex((prev) => (prev + 1) % DAILY_PROMPTS.length)
              }
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              New Prompt
            </Button>
          </div>

          <div className="rounded-2xl border border-border bg-surface-muted/75 p-4 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-primary">
              Today&apos;s Think-in-English Prompt
            </div>
            <EnText as="p" className="font-display text-base font-semibold text-ink sm:text-lg">
              {activePrompt.promptEn}
            </EnText>
            <ArText as="p" className="text-sm text-ink-muted">
              {activePrompt.hintAr}
            </ArText>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* 60-Second Countdown Timer Strip */}
          <div className="rounded-2xl border border-border bg-surface-elevated p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={cn(
                    "flex size-10 items-center justify-center rounded-xl border",
                    timerStatus === "running"
                      ? "border-primary/40 bg-primary-soft text-primary"
                      : timerStatus === "finished"
                        ? "border-accent/40 bg-accent-soft text-accent-ink"
                        : "border-border bg-surface-muted text-ink-muted",
                  )}
                >
                  <Clock className="size-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="text-xs font-medium text-ink-muted">
                    60-Second Sprint Timer
                  </div>
                  <div className="font-mono text-2xl font-bold tracking-tight text-ink tabular-nums">
                    {formatTimer(secondsLeft)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {timerStatus === "running" ? (
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={handlePauseTimer}
                  >
                    <Pause className="size-4" aria-hidden="true" />
                    Pause
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="md"
                    onClick={handleStartTimer}
                  >
                    <Play className="size-4" aria-hidden="true" />
                    {timerStatus === "paused" ? "Resume Sprint" : "Start 60s Sprint"}
                  </Button>
                )}

                <Button
                  variant="outline"
                  size="md"
                  onClick={handleResetTimer}
                  disabled={
                    secondsLeft === SPRINT_DURATION_SECONDS &&
                    timerStatus === "idle"
                  }
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  Reset
                </Button>
              </div>
            </div>

            <Progress
              value={secondsLeft}
              max={SPRINT_DURATION_SECONDS}
              label="60-second sprint countdown"
              indicatorClassName={
                secondsLeft <= 10 ? "bg-accent" : "bg-primary"
              }
            />
          </div>

          {/* Mode Toggle + Mood Selector */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Journal input mode"
              className="inline-flex rounded-xl border border-border bg-surface-muted p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === "text"}
                onClick={() => setInputMode("text")}
                className={cn(
                  "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-3.5 text-xs font-medium transition-colors",
                  inputMode === "text"
                    ? "bg-surface text-ink shadow-xs"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                <Keyboard className="size-3.5" aria-hidden="true" />
                Quick Text
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === "voice"}
                onClick={() => setInputMode("voice")}
                className={cn(
                  "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-3.5 text-xs font-medium transition-colors",
                  inputMode === "voice"
                    ? "bg-surface text-ink shadow-xs"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                <Mic className="size-3.5" aria-hidden="true" />
                Voice Note
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-ink-muted mr-1">Mood:</span>
              {MOOD_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setMood(option)}
                  className={cn(
                    "min-h-9 cursor-pointer rounded-full border px-3 text-xs font-medium transition-colors",
                    mood === option
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border bg-surface text-ink-muted hover:text-ink",
                  )}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmitJournal} className="space-y-4">
            {/* Voice Note Controls when in Voice mode */}
            {inputMode === "voice" ? (
              <div className="space-y-3 rounded-2xl border border-primary/25 bg-primary-soft/30 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      Speak straight in English for 60 seconds
                    </p>
                    <ArText as="p" className="text-xs text-ink-muted">
                      {speechSupported
                        ? "سجّل صوتك وهيتكتب قدامك لايف — ما توقفش تصلّح لنفسك وأنت بتتكلم."
                        : "سجّل صوتك بالمايك واضغط إرسال، أو عدّل النص تحت قبل التحليل."}
                    </ArText>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isRecording ? (
                      <Button
                        type="button"
                        variant="danger"
                        size="md"
                        onClick={handleStopVoiceNote}
                      >
                        <Square className="size-4" aria-hidden="true" />
                        Stop Voice Note
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        onClick={() => void handleStartVoiceNote()}
                      >
                        <Mic className="size-4" aria-hidden="true" />
                        {recordedAudio ? "Record Again" : "Start Voice Note"}
                      </Button>
                    )}

                    {recordedAudio ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="md"
                        onClick={() => void handleToggleVoicePlayback()}
                      >
                        {isPlayingVoice ? (
                          <>
                            <Square className="size-3.5" aria-hidden="true" />
                            Stop
                          </>
                        ) : (
                          <>
                            <Play className="size-3.5" aria-hidden="true" />
                            Play Note
                          </>
                        )}
                      </Button>
                    ) : null}
                  </div>
                </div>

                {interimTranscript ? (
                  <div className="rounded-xl border border-border bg-surface px-3 py-2 text-xs italic text-ink-muted">
                    Listening: <EnText>{interimTranscript}</EnText>
                  </div>
                ) : null}

                {recordedAudio && !entryText.trim() ? (
                  <p className="text-xs font-medium text-primary">
                    Voice note recorded! Ready to transcribe and rewrite when you
                    submit.
                  </p>
                ) : null}

                {voiceNoteHint ? (
                  <p className="rounded-xl border border-accent/30 bg-accent-soft px-3 py-2 text-xs text-accent-ink">
                    {voiceNoteHint}
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Quick Text / Editable Transcript Area */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <label htmlFor="daily-journal-textarea" className="font-medium">
                  {inputMode === "voice"
                    ? "Live Transcript / Optional Notes"
                    : "Your Raw 60-Second English Thought"}
                </label>
                <span className="font-mono tabular-nums">
                  {wordCount} {wordCount === 1 ? "word" : "words"}
                </span>
              </div>
              <Textarea
                id="daily-journal-textarea"
                dir="ltr"
                lang="en"
                rows={4}
                value={entryText}
                onChange={(e) => setEntryText(e.target.value)}
                placeholder="Start typing without overthinking grammar... e.g. Today I worked on a tricky bug and I am agree we need better logs."
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <ArText as="p" className="text-xs text-ink-muted">
                الهدف هنا الجرأة والسرعة — الكوتش هيوريك النيتيف كان هيقولها إزاي
                بعد ما تخلص.
              </ArText>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                disabled={
                  submitting ||
                  (entryText.trim().length < 5 && !recordedAudio?.base64)
                }
              >
                {submitting ? (
                  <>
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    Generating Native Rewrite...
                  </>
                ) : (
                  <>
                    <Send className="size-4" aria-hidden="true" />
                    Get Native Rewrite
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Featured / Latest Native Rewrite + Takeaways Card */}
      {loadingEntries ? (
        <Card className="animate-pulse">
          <CardHeader>
            <div className="h-5 w-44 rounded-full bg-surface-muted" />
            <div className="mt-2 h-6 w-72 rounded-lg bg-surface-muted" />
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="h-20 rounded-xl bg-surface-muted" />
            <div className="h-16 rounded-xl bg-surface-muted" />
          </CardContent>
        </Card>
      ) : entriesError ? (
        <Card className="border-danger/30 bg-danger-soft/40">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-5">
            <p className="text-sm font-medium text-danger">{entriesError}</p>
            <Button variant="outline" onClick={() => void loadEntries()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : featuredEntry ? (
        <JournalCoachingCard
          entry={featuredEntry}
          isLatest
          savingPhraseKey={savingPhraseKey}
          savedPhraseKeys={savedPhraseKeys}
          onSaveTakeaway={handleSaveTakeawayToFlashcards}
        />
      ) : (
        <Card>
          <CardContent className="py-8 text-center space-y-2">
            <p className="font-display text-base font-semibold text-ink">
              No journal sprints yet
            </p>
            <ArText as="p" className="text-sm text-ink-muted">
              اكتب أو سجّل أول دقيقة ليك النهارده وهتشوف الصياغة الطبيعية والتعبيرات
              المهمة هنا.
            </ArText>
          </CardContent>
        </Card>
      )}

      {/* Previous Journal Entries Timeline */}
      {timelineEntries.length > 0 ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-ink">
              Previous Journal Timeline ({timelineEntries.length})
            </h3>
            <span className="text-xs text-ink-muted">
              Tap any word in native rewrites to translate or save
            </span>
          </div>

          <div className="relative space-y-4 border-l-2 border-border pl-4 sm:pl-6">
            {timelineEntries.map((entry) => (
              <div key={entry.id} className="relative">
                <span
                  aria-hidden="true"
                  className="absolute -left-[23px] top-6 size-3 rounded-full border-2 border-surface bg-primary sm:-left-[31px]"
                />
                <JournalCoachingCard
                  entry={entry}
                  isLatest={false}
                  savingPhraseKey={savingPhraseKey}
                  savedPhraseKeys={savedPhraseKeys}
                  onSaveTakeaway={handleSaveTakeawayToFlashcards}
                />
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

interface JournalCoachingCardProps {
  entry: JournalEntryDto;
  isLatest: boolean;
  savingPhraseKey: string | null;
  savedPhraseKeys: Set<string>;
  onSaveTakeaway: (params: {
    entryId: string;
    phrase: string;
    meaningAr: string;
    explanationAr: string;
    contextSentence: string;
  }) => Promise<void>;
}

function JournalCoachingCard({
  entry,
  isLatest,
  savingPhraseKey,
  savedPhraseKeys,
  onSaveTakeaway,
}: JournalCoachingCardProps) {
  return (
    <Card
      className={cn(
        "border-border bg-surface",
        isLatest && "border-primary/40 shadow-sm",
      )}
    >
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {isLatest ? (
              <Badge variant="primary">Latest Rewrite</Badge>
            ) : null}
            <Badge variant="mono">CEFR {entry.cefrEstimate}</Badge>
            {entry.mood ? <Badge variant="outline">{entry.mood}</Badge> : null}
          </div>
          <span className="text-xs text-ink-muted">
            {formatEntryDate(entry.createdAt)}
          </span>
        </div>

        <CardDescription className="text-xs">
          Prompt: <EnText className="text-ink">{entry.promptEn}</EnText>
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Raw vs Native Rewrite */}
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-border bg-surface-muted/60 p-3.5 space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              What You Said
            </div>
            <EnText as="p" className="text-sm leading-relaxed text-ink-muted">
              {entry.entryText}
            </EnText>
          </div>

          <div className="rounded-xl border border-primary/30 bg-primary-soft/35 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                How a Native Speaker Would Say This
              </span>
              <div className="flex items-center gap-1.5">
                <AudioButton
                  text={entry.correctedText}
                  accent="US"
                  size="sm"
                  label="US"
                />
                <AudioButton
                  text={entry.correctedText}
                  accent="UK"
                  size="sm"
                  label="UK"
                  variant="outline"
                />
              </div>
            </div>

            <InteractiveText
              text={entry.correctedText}
              sourceType="journal"
              className="text-sm sm:text-base leading-relaxed text-ink space-y-1"
            />
          </div>
        </div>

        {/* Egyptian Arabic Coaching Feedback */}
        <div className="rounded-xl border border-border bg-surface-elevated p-3.5 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-accent-ink">
              Egyptian Coach Notes
            </span>
            <ArText className="text-[11px] text-ink-muted">تقييم الكوتش</ArText>
          </div>
          <ArText as="p" className="text-sm text-ink">
            {entry.feedbackAr}
          </ArText>
        </div>

        {/* Key Vocabulary / Grammar Takeaways */}
        {entry.keyTakeaways.length > 0 ? (
          <div className="space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Key Vocabulary &amp; Grammar Takeaways
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {entry.keyTakeaways.map((takeaway, idx) => {
                const key = `${entry.id}::${takeaway.phrase.toLowerCase()}`;
                const isSaving = savingPhraseKey === key;
                const isSaved = savedPhraseKeys.has(key);

                return (
                  <div
                    key={`${entry.id}-tk-${idx}`}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface-muted/50 p-3.5"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <EnText className="font-display text-sm font-semibold text-ink">
                          {takeaway.phrase}
                        </EnText>
                        <AudioButton
                          text={takeaway.phrase}
                          accent="US"
                          size="sm"
                          label=""
                          variant="ghost"
                          className="min-h-8 px-1.5"
                        />
                      </div>
                      <ArText
                        as="p"
                        className="text-sm font-medium text-primary"
                      >
                        {takeaway.meaningAr}
                      </ArText>
                      <ArText as="p" className="text-xs text-ink-muted">
                        {takeaway.explanationAr}
                      </ArText>
                    </div>

                    <Button
                      variant={isSaved ? "secondary" : "soft"}
                      size="sm"
                      disabled={isSaving || isSaved}
                      onClick={() =>
                        void onSaveTakeaway({
                          entryId: entry.id,
                          phrase: takeaway.phrase,
                          meaningAr: takeaway.meaningAr,
                          explanationAr: takeaway.explanationAr,
                          contextSentence: entry.correctedText,
                        })
                      }
                    >
                      {isSaving ? (
                        <>
                          <Loader2
                            className="size-3.5 animate-spin"
                            aria-hidden="true"
                          />
                          Saving...
                        </>
                      ) : isSaved ? (
                        <>
                          <Check
                            className="size-3.5 text-success"
                            aria-hidden="true"
                          />
                          Saved to Flashcards
                        </>
                      ) : (
                        <>
                          <BookmarkPlus
                            className="size-3.5"
                            aria-hidden="true"
                          />
                          Save to Flashcards
                        </>
                      )}
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
