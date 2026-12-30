"use client";

import * as React from "react";
import { CheckCircle2, ChevronDown, Loader2, Mic, Play, Square } from "lucide-react";
import { toast } from "sonner";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { WeakSoundRecordDto } from "@/lib/speaking/types";
import { cn } from "@/lib/utils";

interface DrillScoreOption {
  label: string;
  hintAr: string;
  score: number;
}

const DRILL_SCORE_OPTIONS: DrillScoreOption[] = [
  { label: "Not yet", hintAr: "محتاجة تدريب", score: 70 },
  { label: "Clear", hintAr: "واضحة", score: 84 },
  { label: "Perfect", hintAr: "مظبوطة", score: 95 },
];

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

export function WeakSoundsTracker() {
  const [weakSounds, setWeakSounds] = React.useState<WeakSoundRecordDto[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Active micro-drill state
  const [activeDrillId, setActiveDrillId] = React.useState<string | null>(null);
  const [submittingId, setSubmittingId] = React.useState<string | null>(null);

  // MediaRecorder state for micro-drill
  const [isRecording, setIsRecording] = React.useState(false);
  const [recordingSeconds, setRecordingSeconds] = React.useState(0);
  const [recordedUrl, setRecordedUrl] = React.useState<string | null>(null);
  const [isPlayingBack, setIsPlayingBack] = React.useState(false);
  const [micNote, setMicNote] = React.useState<string | null>(null);

  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const mediaStreamRef = React.useRef<MediaStream | null>(null);
  /** Goes up when a recording starts or its drill closes, so a microphone allowed after that is closed at once. */
  const recordingEpochRef = React.useRef(0);
  const chunksRef = React.useRef<Blob[]>([]);
  const timerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const playbackAudioRef = React.useRef<HTMLAudioElement | null>(null);

  const stopRecordingResources = React.useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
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
    setIsRecording(false);
  }, []);

  const clearRecordedAudio = React.useCallback(() => {
    if (playbackAudioRef.current) {
      playbackAudioRef.current.pause();
      playbackAudioRef.current = null;
    }
    setIsPlayingBack(false);
    setRecordedUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  const resetDrillSession = React.useCallback(() => {
    recordingEpochRef.current += 1;
    stopRecordingResources();
    clearRecordedAudio();
    setRecordingSeconds(0);
    setMicNote(null);
  }, [clearRecordedAudio, stopRecordingResources]);

  const fetchWeakSounds = React.useCallback(async () => {
    const response = await fetch("/api/speaking/weak-sounds", {
      cache: "no-store",
    });
    const body = (await response.json().catch(() => null)) as {
      weakSounds?: WeakSoundRecordDto[];
      error?: string;
    } | null;

    if (!response.ok || !body?.weakSounds) {
      throw new Error(body?.error ?? "Could not load tracked weak sounds.");
    }
    return body.weakSounds;
  }, []);

  const loadWeakSounds = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await fetchWeakSounds();
      setWeakSounds(items);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to load weak sounds.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [fetchWeakSounds]);

  React.useEffect(() => {
    let active = true;
    fetchWeakSounds()
      .then((items) => {
        if (!active) return;
        setWeakSounds(items);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message =
          err instanceof Error ? err.message : "Failed to load weak sounds.";
        setError(message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchWeakSounds]);

  React.useEffect(() => {
    return () => {
      stopRecordingResources();
      if (playbackAudioRef.current) {
        playbackAudioRef.current.pause();
        playbackAudioRef.current = null;
      }
      if (recordedUrl) {
        URL.revokeObjectURL(recordedUrl);
      }
    };
  }, [recordedUrl, stopRecordingResources]);

  // Apart from the effect above, which also runs when a recording is replaced.
  React.useEffect(
    () => () => {
      recordingEpochRef.current += 1;
    },
    [],
  );

  const handleToggleDrill = (id: string) => {
    if (activeDrillId === id) {
      resetDrillSession();
      setActiveDrillId(null);
      return;
    }
    resetDrillSession();
    setActiveDrillId(id);
  };

  const handleStartRecording = async () => {
    setMicNote(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicNote(
        "This browser can't record. Say it out loud, then choose how it sounded.",
      );
      return;
    }

    clearRecordedAudio();

    const epoch = ++recordingEpochRef.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (recordingEpochRef.current !== epoch) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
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

      recorder.onstop = () => {
        const blobType = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: blobType });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          setRecordedUrl(url);
        }
        if (mediaStreamRef.current) {
          for (const track of mediaStreamRef.current.getTracks()) {
            track.stop();
          }
          mediaStreamRef.current = null;
        }
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setIsRecording(false);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      if (recordingEpochRef.current !== epoch) return;
      stopRecordingResources();
      setMicNote(
        "The microphone is blocked. Say it out loud, then choose how it sounded.",
      );
    }
  };

  const handleStopRecording = () => {
    stopRecordingResources();
  };

  const handleTogglePlayback = async () => {
    if (!recordedUrl) return;
    if (isPlayingBack && playbackAudioRef.current) {
      playbackAudioRef.current.pause();
      playbackAudioRef.current.currentTime = 0;
      setIsPlayingBack(false);
      return;
    }

    try {
      const audio = new Audio(recordedUrl);
      playbackAudioRef.current = audio;
      audio.onended = () => setIsPlayingBack(false);
      audio.onerror = () => {
        setIsPlayingBack(false);
        toast.error("Could not play back your recording.");
      };
      setIsPlayingBack(true);
      await audio.play();
    } catch {
      setIsPlayingBack(false);
      toast.error("Could not play back your recording.");
    }
  };

  const handleCompleteDrill = async (item: WeakSoundRecordDto, score: number) => {
    setSubmittingId(item.id);

    try {
      const response = await fetch("/api/speaking/weak-sounds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          score,
        }),
      });

      const body = (await response.json().catch(() => null)) as {
        weakSounds?: WeakSoundRecordDto[];
        error?: string;
      } | null;

      if (!response.ok || !body?.weakSounds) {
        throw new Error(body?.error ?? "Could not record drill completion.");
      }

      setWeakSounds(body.weakSounds);
      const updated = body.weakSounds.find((entry) => entry.id === item.id);
      toast.success(`عاش! ${item.label}: ${updated?.masteryScore ?? item.masteryScore}%`);

      resetDrillSession();
      setActiveDrillId(null);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to save drill result.";
      toast.error(message);
    } finally {
      setSubmittingId(null);
    }
  };

  const sorted = React.useMemo(
    () => [...weakSounds].sort((a, b) => a.masteryScore - b.masteryScore),
    [weakSounds],
  );

  if (loading) {
    return (
      <div className="space-y-2" aria-label="Loading your sounds" role="status">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="h-18 rounded-2xl bg-surface-muted motion-safe:animate-pulse" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <Card className="border-danger/30 bg-danger-soft/40">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-5">
          <p className="font-medium text-danger">{error}</p>
          <Button variant="outline" onClick={() => void loadWeakSounds()}>
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (sorted.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center">
        <CheckCircle2 className="size-8 text-success" aria-hidden="true" />
        <p className="font-display text-lg font-semibold text-ink">No sounds to practice yet</p>
        <ArText as="p" className="text-sm text-ink-muted">
          اتكلم مع الكوتش، وأي صوت محتاج تظبيط هيظهر هنا.
        </ArText>
      </div>
    );
  }

  return (
    <section aria-label="Sounds to practice" className="space-y-3">
      <ArText as="p" className="text-sm text-ink-muted">
        اختار صوت واتمرن عليه دقيقة. الأضعف فوق.
      </ArText>
      <ul className="space-y-2">
        {sorted.map((item) => {
          const open = activeDrillId === item.id;
          const saving = submittingId === item.id;
          return (
            <li
              key={item.id}
              className={cn("rounded-2xl border bg-surface", open ? "border-primary/50" : "border-border")}
            >
              <button
                type="button"
                aria-expanded={open}
                aria-controls={`sound-${item.id}`}
                disabled={submittingId !== null}
                onClick={() => handleToggleDrill(item.id)}
                className="flex min-h-18 w-full cursor-pointer items-center gap-3 rounded-2xl px-4 py-3 text-left"
              >
                <span className="min-w-0 flex-1 space-y-1.5">
                  <EnText className="block text-sm font-semibold text-ink">{item.label}</EnText>
                  <Progress
                    value={item.masteryScore}
                    label={`${item.label} mastery`}
                    indicatorClassName={item.masteryScore >= 80 ? "bg-success" : "bg-primary"}
                  />
                </span>
                <span className="text-xs text-ink-muted tabular-nums">{item.masteryScore}%</span>
                <ChevronDown
                  className={cn(
                    "size-4 shrink-0 text-ink-muted transition-transform motion-reduce:transition-none",
                    open && "rotate-180",
                  )}
                  aria-hidden="true"
                />
              </button>

              {open ? (
                <div id={`sound-${item.id}`} className="space-y-4 border-t border-border px-4 py-4">
                  <ArText as="p" className="text-sm text-ink">
                    {item.tipAr}
                  </ArText>

                  <ul className="space-y-2">
                    {[item.exampleWord, ...item.drillSentences].map((text, idx) => (
                      <li key={`${idx}-${text}`} className="flex items-center justify-between gap-3">
                        <InteractiveText
                          text={text}
                          sourceType="weak_sound_drill"
                          className="min-w-0 text-base leading-relaxed text-ink [&_p]:m-0"
                        />
                        <AudioButton text={text} size="sm" label="" className="shrink-0" />
                      </li>
                    ))}
                  </ul>

                  <div className="flex flex-wrap gap-2">
                    {isRecording ? (
                      <Button variant="danger" onClick={handleStopRecording}>
                        <Square className="size-4" aria-hidden="true" />
                        Stop ({recordingSeconds}s)
                      </Button>
                    ) : (
                      <Button variant={recordedUrl ? "outline" : "primary"} onClick={() => void handleStartRecording()}>
                        <Mic className="size-4" aria-hidden="true" />
                        {recordedUrl ? "Record again" : "Record yourself"}
                      </Button>
                    )}
                    {recordedUrl ? (
                      <Button variant="outline" onClick={() => void handleTogglePlayback()}>
                        {isPlayingBack ? (
                          <Square className="size-4" aria-hidden="true" />
                        ) : (
                          <Play className="size-4" aria-hidden="true" />
                        )}
                        {isPlayingBack ? "Stop" : "Hear yourself"}
                      </Button>
                    ) : null}
                  </div>
                  {micNote ? (
                    <p role="status" className="rounded-xl bg-accent-soft px-3 py-2 text-sm text-accent-ink">
                      {micNote}
                    </p>
                  ) : null}

                  <div role="group" aria-label="How did it sound?" className="space-y-2">
                    <p className="flex items-center gap-2 text-sm font-medium text-ink">
                      How did it sound?
                      {saving ? (
                        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-label="Saving" />
                      ) : null}
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {DRILL_SCORE_OPTIONS.map((option) => (
                        <button
                          key={option.score}
                          type="button"
                          disabled={isRecording || submittingId !== null}
                          onClick={() => void handleCompleteDrill(item, option.score)}
                          className="min-h-14 cursor-pointer rounded-xl border border-border bg-surface px-2 py-2 text-center transition-colors hover:border-primary hover:bg-primary-soft disabled:cursor-default disabled:opacity-50"
                        >
                          <span className="block text-sm font-semibold text-ink">{option.label}</span>
                          <ArText className="block text-center text-xs text-ink-muted">{option.hintAr}</ArText>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
