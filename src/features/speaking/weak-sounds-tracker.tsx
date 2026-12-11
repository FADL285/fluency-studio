"use client";

import * as React from "react";
import {
  AudioWaveform,
  CheckCircle2,
  Flame,
  Loader2,
  Mic,
  Play,
  RefreshCw,
  Square,
  Target,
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
import type { WeakSoundRecordDto } from "@/lib/speaking/types";
import { cn } from "@/lib/utils";

type FilterMode = "all" | "focus";

interface DrillScoreOption {
  label: string;
  hintAr: string;
  score: number;
}

const DRILL_SCORE_OPTIONS: DrillScoreOption[] = [
  { label: "Still Warming Up", hintAr: "لسه محتاجة تدريب كمان", score: 70 },
  { label: "Pretty Clear", hintAr: "نطقتها كويس وواضحة", score: 84 },
  { label: "Nailed It", hintAr: "طالعة نيتيف مظبوط", score: 95 },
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

function formatLastPracticed(iso: string | null): string {
  if (!iso) return "Not practiced yet";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "Recently practiced";
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.round(diffHours / 24);
  return `${diffDays}d ago`;
}

export function WeakSoundsTracker() {
  const [weakSounds, setWeakSounds] = React.useState<WeakSoundRecordDto[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState<FilterMode>("all");

  // Active micro-drill state
  const [activeDrillId, setActiveDrillId] = React.useState<string | null>(null);
  const [sentenceIndexById, setSentenceIndexById] = React.useState<
    Record<string, number>
  >({});
  const [selfChecked, setSelfChecked] = React.useState(false);
  const [selectedScore, setSelectedScore] = React.useState<number>(84);
  const [submittingId, setSubmittingId] = React.useState<string | null>(null);

  // MediaRecorder state for micro-drill
  const [isRecording, setIsRecording] = React.useState(false);
  const [recordingSeconds, setRecordingSeconds] = React.useState(0);
  const [recordedUrl, setRecordedUrl] = React.useState<string | null>(null);
  const [isPlayingBack, setIsPlayingBack] = React.useState(false);
  const [micNote, setMicNote] = React.useState<string | null>(null);

  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const mediaStreamRef = React.useRef<MediaStream | null>(null);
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
    stopRecordingResources();
    clearRecordedAudio();
    setSelfChecked(false);
    setSelectedScore(84);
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
        "Voice recording isn't available in this browser — use the self-check toggle below after speaking out loud.",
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

      recorder.onstop = () => {
        const blobType = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: blobType });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          setRecordedUrl(url);
          setSelfChecked(true);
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
      stopRecordingResources();
      setMicNote(
        "Microphone access was blocked. Practice out loud and use the self-check toggle below to complete the drill.",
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

  const handleCompleteDrill = async (item: WeakSoundRecordDto) => {
    if (!selfChecked && !recordedUrl) {
      toast.info("Record your voice or check the self-check box first.");
      return;
    }

    setSubmittingId(item.id);
    const previousScore = item.masteryScore;

    try {
      const response = await fetch("/api/speaking/weak-sounds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          score: selectedScore,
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
      const nextScore = updated?.masteryScore ?? previousScore;
      const delta = Math.max(0, nextScore - previousScore);

      toast.success(
        delta > 0
          ? `عاش! ${item.label} mastery boosted +${delta}% -> ${nextScore}%`
          : `عاش! ${item.label} drill logged (${nextScore}% mastery).`,
      );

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

  const avgMastery = React.useMemo(() => {
    if (weakSounds.length === 0) return 0;
    const total = weakSounds.reduce((sum, item) => sum + item.masteryScore, 0);
    return Math.round(total / weakSounds.length);
  }, [weakSounds]);

  const needsFocusCount = React.useMemo(
    () => weakSounds.filter((item) => item.masteryScore < 75).length,
    [weakSounds],
  );

  const visibleSounds = React.useMemo(() => {
    const list =
      filter === "focus"
        ? weakSounds.filter((item) => item.masteryScore < 75)
        : weakSounds;
    return [...list].sort((a, b) => a.masteryScore - b.masteryScore);
  }, [filter, weakSounds]);

  return (
    <section aria-label="Pronunciation Weak Sounds Tracker" className="space-y-5">
      {/* Summary Header Card */}
      <Card className="overflow-hidden border-border bg-surface">
        <CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="accent">
                <Target className="size-3.5" aria-hidden="true" />
                Phoneme Precision
              </Badge>
              <Badge variant="outline">
                {weakSounds.length} Tracked Patterns
              </Badge>
            </div>
            <CardTitle className="text-xl sm:text-2xl">
              Weak Sounds &amp; Micro-Drills
            </CardTitle>
            <CardDescription className="max-w-2xl">
              Sounds spotted from your voice sessions and shadowing attempts,
              ranked so the ones needing attention appear first.
            </CardDescription>
            <ArText as="p" className="text-sm text-primary font-medium">
              اتمرّن دقيقة واحدة على كل صوت بيعمل لخبطة بين العربي والإنجليزي
              عشان مخارجك تطلع طبيعية.
            </ArText>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <div className="rounded-xl border border-border bg-surface-muted px-3.5 py-2 text-center">
              <div className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                Avg Mastery
              </div>
              <div className="font-display text-lg font-bold text-primary tabular-nums">
                {avgMastery}%
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface-muted px-3.5 py-2 text-center">
              <div className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                Needs Focus
              </div>
              <div className="font-display text-lg font-bold text-accent-ink tabular-nums">
                {needsFocusCount}
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3">
          <div className="inline-flex rounded-xl border border-border bg-surface-muted p-1">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={cn(
                "min-h-10 cursor-pointer rounded-lg px-3.5 text-xs font-medium transition-colors",
                filter === "all"
                  ? "bg-surface text-ink shadow-xs"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              All Patterns ({weakSounds.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter("focus")}
              className={cn(
                "min-h-10 cursor-pointer rounded-lg px-3.5 text-xs font-medium transition-colors",
                filter === "focus"
                  ? "bg-surface text-ink shadow-xs"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              Needs Focus ({needsFocusCount})
            </button>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => void loadWeakSounds()}
            disabled={loading}
          >
            <RefreshCw
              className={cn("size-3.5", loading && "animate-spin")}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </CardContent>
      </Card>

      {/* Loading / Error / Empty states */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((idx) => (
            <Card key={idx} className="animate-pulse">
              <CardHeader>
                <div className="h-5 w-32 rounded-full bg-surface-muted" />
                <div className="mt-2 h-6 w-48 rounded-lg bg-surface-muted" />
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="h-2.5 w-full rounded-full bg-surface-muted" />
                <div className="h-16 w-full rounded-xl bg-surface-muted" />
                <div className="h-11 w-40 rounded-xl bg-surface-muted" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : error ? (
        <Card className="border-danger/30 bg-danger-soft/40">
          <CardContent className="flex flex-col items-start justify-between gap-3 py-5 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <p className="font-medium text-danger">{error}</p>
              <ArText as="p" className="text-sm text-ink-muted">
                مقدرناش نحمّل نقاط الضعف دلوقتي — جرّب تاني.
              </ArText>
            </div>
            <Button variant="outline" onClick={() => void loadWeakSounds()}>
              Try Again
            </Button>
          </CardContent>
        </Card>
      ) : visibleSounds.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-2 py-10 text-center">
            <CheckCircle2 className="size-8 text-success" aria-hidden="true" />
            <p className="font-display text-lg font-semibold text-ink">
              {filter === "focus"
                ? "All tracked sounds are above 75% mastery!"
                : "No pronunciation weaknesses logged yet."}
            </p>
            <ArText as="p" className="text-sm text-ink-muted">
              {filter === "focus"
                ? "ممتاز! كل الأصوات المتسجلة عدّت ٧٥٪ — ممكن تراجعهم كلهم أو تتمرّن مع الكوتش."
                : "ابدأ جلسة كلام أو شادوينج وأي صوت محتاج تظبيط هيظهر هنا فوراً."}
            </ArText>
            {filter === "focus" ? (
              <Button
                variant="soft"
                className="mt-2"
                onClick={() => setFilter("all")}
              >
                Show All Patterns
              </Button>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visibleSounds.map((item) => {
            const isDrillOpen = activeDrillId === item.id;
            const selectedIdx = sentenceIndexById[item.id] ?? 0;
            const activeSentence =
              item.drillSentences[selectedIdx] ??
              item.drillSentences[0] ??
              `Practice the ${item.label} sound in "${item.exampleWord}".`;

            const masteryTone =
              item.masteryScore >= 80
                ? "bg-success"
                : item.masteryScore >= 55
                  ? "bg-primary"
                  : "bg-accent";

            return (
              <Card
                key={item.id}
                className={cn(
                  "flex flex-col justify-between transition-colors",
                  isDrillOpen && "border-primary/50 ring-1 ring-primary/20",
                )}
              >
                <div>
                  <CardHeader className="gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="mono" className="font-mono text-xs">
                          <EnText>{item.phonemeOrPattern}</EnText>
                        </Badge>
                        <Badge
                          variant={item.errorCount >= 3 ? "danger" : "accent"}
                        >
                          <Flame className="size-3" aria-hidden="true" />
                          {item.errorCount}{" "}
                          {item.errorCount === 1 ? "hit" : "hits"}
                        </Badge>
                      </div>

                      <span className="text-xs text-ink-muted">
                        {formatLastPracticed(item.lastPracticedAt)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="text-lg">
                        <EnText>{item.label}</EnText>
                      </CardTitle>
                      <div className="flex items-center gap-1.5 rounded-full border border-border bg-surface-muted px-2.5 py-1">
                        <span className="text-xs text-ink-muted">e.g.</span>
                        <EnText className="font-mono text-xs font-semibold text-ink">
                          {item.exampleWord}
                        </EnText>
                        <AudioButton
                          text={item.exampleWord}
                          accent="US"
                          size="sm"
                          label=""
                          variant="ghost"
                          className="min-h-8 px-1.5"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-ink-muted">
                          Mastery Score
                        </span>
                        <span className="font-mono font-semibold text-ink tabular-nums">
                          {item.masteryScore}%
                        </span>
                      </div>
                      <Progress
                        value={item.masteryScore}
                        label={`${item.label} mastery score`}
                        indicatorClassName={masteryTone}
                      />
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    {/* Egyptian Arabic Tip */}
                    <div className="rounded-xl border border-border bg-surface-muted/70 p-3.5">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                          Egyptian Coach Tip
                        </span>
                        <ArText className="text-[11px] text-ink-muted">
                          نصيحة النطق
                        </ArText>
                      </div>
                      <ArText as="p" className="text-sm text-ink">
                        {item.tipAr}
                      </ArText>
                    </div>

                    {/* Target Drill Sentences */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                          Target Drill Sentences
                        </span>
                        <span className="text-[11px] text-ink-muted">
                          Tap any word to inspect
                        </span>
                      </div>

                      <div className="space-y-2">
                        {item.drillSentences.map((sentence, idx) => (
                          <div
                            key={`${item.id}-sent-${idx}`}
                            className="rounded-xl border border-border bg-surface-elevated p-3"
                          >
                            <InteractiveText
                              text={sentence}
                              sourceType="weak_sound_drill"
                              className="text-sm leading-relaxed space-y-0"
                            />
                            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <AudioButton
                                  text={sentence}
                                  accent="US"
                                  size="sm"
                                  label="US"
                                />
                                <AudioButton
                                  text={sentence}
                                  accent="UK"
                                  size="sm"
                                  label="UK"
                                  variant="outline"
                                />
                              </div>
                              {isDrillOpen && item.drillSentences.length > 1 ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSentenceIndexById((prev) => ({
                                      ...prev,
                                      [item.id]: idx,
                                    }))
                                  }
                                  className={cn(
                                    "min-h-9 cursor-pointer rounded-lg px-2.5 text-xs font-medium transition-colors",
                                    selectedIdx === idx
                                      ? "bg-primary-soft text-primary"
                                      : "text-ink-muted hover:bg-surface-muted hover:text-ink",
                                  )}
                                >
                                  {selectedIdx === idx
                                    ? "Active Drill"
                                    : "Drill This"}
                                </button>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Interactive Micro-Drill Panel */}
                    {isDrillOpen ? (
                      <div className="space-y-3.5 rounded-2xl border border-primary/30 bg-primary-soft/35 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
                              <AudioWaveform
                                className="size-3.5"
                                aria-hidden="true"
                              />
                              Micro-Drill Studio
                            </div>
                            <ArText
                              as="p"
                              className="mt-0.5 text-xs text-ink-muted"
                            >
                              اسمع الجملة، سجّل صوتك أو انطقها بصوت عالي، وبعدها
                              اختار تقييمك واضغط Complete Drill.
                            </ArText>
                          </div>
                        </div>

                        <div className="rounded-xl border border-border bg-surface p-3">
                          <EnText
                            as="p"
                            className="text-sm font-medium text-ink"
                          >
                            {activeSentence}
                          </EnText>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <AudioButton
                              text={activeSentence}
                              accent="US"
                              size="sm"
                              label="Listen US"
                            />
                            <AudioButton
                              text={activeSentence}
                              accent="UK"
                              size="sm"
                              label="Listen UK"
                              variant="outline"
                            />
                          </div>
                        </div>

                        {/* Recorder + Playback controls */}
                        <div className="flex flex-wrap items-center gap-2">
                          {isRecording ? (
                            <Button
                              variant="danger"
                              size="md"
                              onClick={handleStopRecording}
                            >
                              <Square className="size-4" aria-hidden="true" />
                              Stop Recording ({recordingSeconds}s)
                            </Button>
                          ) : (
                            <Button
                              variant="secondary"
                              size="md"
                              onClick={() => void handleStartRecording()}
                            >
                              <Mic className="size-4 text-primary" aria-hidden="true" />
                              {recordedUrl ? "Re-record" : "Record Attempt"}
                            </Button>
                          )}

                          {recordedUrl ? (
                            <Button
                              variant="outline"
                              size="md"
                              onClick={() => void handleTogglePlayback()}
                            >
                              {isPlayingBack ? (
                                <>
                                  <Square className="size-3.5" aria-hidden="true" />
                                  Stop Playback
                                </>
                              ) : (
                                <>
                                  <Play className="size-3.5" aria-hidden="true" />
                                  Play My Voice
                                </>
                              )}
                            </Button>
                          ) : null}
                        </div>

                        {micNote ? (
                          <p className="rounded-lg border border-accent/30 bg-accent-soft px-3 py-2 text-xs text-accent-ink">
                            {micNote}
                          </p>
                        ) : null}

                        {/* Self-check toggle */}
                        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-surface px-3 py-2">
                          <input
                            type="checkbox"
                            checked={selfChecked}
                            onChange={(e) => setSelfChecked(e.target.checked)}
                            className="size-4 accent-primary"
                          />
                          <span className="text-sm font-medium text-ink">
                            I spoke the target sound out loud and checked the
                            pronunciation
                          </span>
                        </label>

                        {/* Confidence rating */}
                        <div className="space-y-1.5">
                          <div className="text-xs font-medium text-ink-muted">
                            How clean did the target sound come out?
                          </div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            {DRILL_SCORE_OPTIONS.map((opt) => {
                              const selected = selectedScore === opt.score;
                              return (
                                <button
                                  key={opt.score}
                                  type="button"
                                  onClick={() => {
                                    setSelectedScore(opt.score);
                                    setSelfChecked(true);
                                  }}
                                  className={cn(
                                    "min-h-11 cursor-pointer rounded-xl border px-3 py-2 text-left transition-colors",
                                    selected
                                      ? "border-primary bg-surface text-ink shadow-xs"
                                      : "border-border bg-surface/60 text-ink-muted hover:bg-surface",
                                  )}
                                >
                                  <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                                    <span>{opt.label}</span>
                                    <span className="font-mono text-primary">
                                      {opt.score}
                                    </span>
                                  </div>
                                  <ArText
                                    as="div"
                                    className="text-[11px] text-ink-muted"
                                  >
                                    {opt.hintAr}
                                  </ArText>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Complete Drill CTA */}
                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          <Button
                            variant="ghost"
                            size="md"
                            onClick={() => handleToggleDrill(item.id)}
                          >
                            Cancel
                          </Button>
                          <Button
                            variant="primary"
                            size="md"
                            disabled={
                              submittingId === item.id ||
                              (!selfChecked && !recordedUrl)
                            }
                            onClick={() => void handleCompleteDrill(item)}
                          >
                            {submittingId === item.id ? (
                              <>
                                <Loader2
                                  className="size-4 animate-spin"
                                  aria-hidden="true"
                                />
                                Saving Drill...
                              </>
                            ) : (
                              <>
                                <CheckCircle2
                                  className="size-4"
                                  aria-hidden="true"
                                />
                                Complete Drill
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </CardContent>
                </div>

                {!isDrillOpen ? (
                  <div className="border-t border-border/70 p-5 pt-3 sm:p-6 sm:pt-3">
                    <Button
                      variant="soft"
                      className="w-full"
                      onClick={() => handleToggleDrill(item.id)}
                    >
                      <Mic className="size-4" aria-hidden="true" />
                      Start Micro-Drill
                    </Button>
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
