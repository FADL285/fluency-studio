"use client";

import * as React from "react";
import { BookmarkPlus, Check, Loader2, Mic, Play, RefreshCw, Send, Square } from "lucide-react";
import { toast } from "sonner";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import type { JournalEntryDto } from "@/lib/speaking/types";
import type { CaptureResponse } from "@/lib/types/domain";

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

const RECORDING_SECONDS = 60;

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
  const [entryText, setEntryText] = React.useState("");
  const [interimTranscript, setInterimTranscript] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const [secondsLeft, setSecondsLeft] = React.useState(RECORDING_SECONDS);

  // Voice Note MediaRecorder + SpeechRecognition state
  const [isRecording, setIsRecording] = React.useState(false);
  const [recordedAudio, setRecordedAudio] = React.useState<{
    base64: string;
    mimeType: string;
    url: string;
  } | null>(null);
  const [isPlayingVoice, setIsPlayingVoice] = React.useState(false);
  const [voiceNoteHint, setVoiceNoteHint] = React.useState<string | null>(null);

  // Vocab save tracking
  const [savingPhraseKey, setSavingPhraseKey] = React.useState<string | null>(
    null,
  );
  const [savedPhraseKeys, setSavedPhraseKeys] = React.useState<Set<string>>(
    () => new Set(),
  );

  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const mediaStreamRef = React.useRef<MediaStream | null>(null);
  /** Goes up with each start and stop, so a microphone allowed after that is closed at once. */
  const recordingEpochRef = React.useRef(0);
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

  const stopVoiceCapture = React.useCallback(() => {
    recordingEpochRef.current += 1;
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

  React.useEffect(
    () => () => {
      stopVoiceCapture();
      playbackRef.current?.pause();
      playbackRef.current = null;
    },
    [stopVoiceCapture],
  );

  // Apart from the effect above, so replacing a recording never stops the one that replaces it.
  const recordedUrl = recordedAudio?.url;
  React.useEffect(
    () => () => {
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    },
    [recordedUrl],
  );

  React.useEffect(() => {
    if (!isRecording) return;
    const endsAt = Date.now() + RECORDING_SECONDS * 1000;
    const interval = setInterval(() => {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) stopVoiceCapture();
    }, 250);
    return () => clearInterval(interval);
  }, [isRecording, stopVoiceCapture]);

  const handleStartVoiceNote = async () => {
    setVoiceNoteHint(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setVoiceNoteHint(
        "This browser can't record. Type your answer instead.",
      );
      return;
    }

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
      // Recording again replaces the last answer, but only once the microphone really works.
      if (recordedAudio) setEntryText("");
      clearRecordedAudio();
      setIsRecording(true);

      setSecondsLeft(RECORDING_SECONDS);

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
      if (recordingEpochRef.current !== epoch) return;
      stopVoiceCapture();
      setVoiceNoteHint(
        "The microphone is blocked. Allow it in the browser, or type your answer.",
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
        "Write a short sentence or record your voice first.",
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

      window.dispatchEvent(new CustomEvent("fluency:speaking-updated"));
      toast.success("عاش! Your corrected version is ready.");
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

  const latest = entries.find((item) => item.id === latestEntryId) ?? null;
  const earlier = entries.filter((item) => item.id !== latestEntryId);

  return (
    <section aria-label="Journal" className="space-y-5">
      <div className="space-y-2">
        <EnText as="p" className="font-display text-lg font-semibold text-ink">
          {activePrompt.promptEn}
        </EnText>
        <ArText as="p" className="text-sm text-ink-muted">
          {activePrompt.hintAr}
        </ArText>
        <Button
          variant="ghost"
          size="sm"
          className="-ml-3"
          disabled={isRecording || submitting}
          onClick={() => setPromptIndex((prev) => (prev + 1) % DAILY_PROMPTS.length)}
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          Another question
        </Button>
      </div>

      <form onSubmit={handleSubmitJournal} className="space-y-3">
        {isRecording ? (
          <div className="space-y-3 rounded-2xl border border-primary/30 bg-surface p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-2xl font-bold text-ink tabular-nums">{formatTimer(secondsLeft)}</span>
              <Button variant="danger" size="lg" onClick={handleStopVoiceNote}>
                <Square className="size-4" aria-hidden="true" />
                Stop
              </Button>
            </div>
            <Progress value={secondsLeft} max={RECORDING_SECONDS} label="Time left" />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={recordedAudio ? "outline" : "primary"}
              size="lg"
              className={recordedAudio ? undefined : "w-full"}
              disabled={submitting}
              onClick={() => void handleStartVoiceNote()}
            >
              <Mic className="size-5" aria-hidden="true" />
              {recordedAudio ? "Record again" : "Speak for one minute"}
            </Button>
            {recordedAudio ? (
              <Button variant="outline" size="lg" onClick={() => void handleToggleVoicePlayback()}>
                {isPlayingVoice ? (
                  <Square className="size-4" aria-hidden="true" />
                ) : (
                  <Play className="size-4" aria-hidden="true" />
                )}
                {isPlayingVoice ? "Stop" : "Hear yourself"}
              </Button>
            ) : null}
          </div>
        )}

        {voiceNoteHint ? (
          <p role="status" className="rounded-xl bg-accent-soft px-3 py-2 text-sm text-accent-ink">
            {voiceNoteHint}
          </p>
        ) : null}

        <Textarea
          dir="ltr"
          lang="en"
          rows={4}
          aria-label="Your answer in English"
          value={interimTranscript ? `${entryText} ${interimTranscript}`.trim() : entryText}
          readOnly={isRecording}
          onChange={(e) => setEntryText(e.target.value)}
          placeholder={recordedAudio ? "Your recording is ready to send." : "Or type your answer here"}
        />

        <Button
          type="submit"
          size="lg"
          variant={entryText.trim() || recordedAudio ? "primary" : "secondary"}
          className="w-full"
          disabled={submitting || isRecording || (entryText.trim().length < 5 && !recordedAudio?.base64)}
        >
          {submitting ? (
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          ) : (
            <Send className="size-4" aria-hidden="true" />
          )}
          {submitting ? "Checking your English…" : "Correct my English"}
        </Button>
      </form>

      {latest ? (
        <JournalCoachingCard
          entry={latest}
          savingPhraseKey={savingPhraseKey}
          savedPhraseKeys={savedPhraseKeys}
          onSaveTakeaway={handleSaveTakeawayToFlashcards}
        />
      ) : null}

      {entriesError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="text-danger">{entriesError}</p>
          <Button variant="outline" disabled={loadingEntries} onClick={() => void loadEntries()}>
            Try again
          </Button>
        </div>
      ) : earlier.length > 0 ? (
        <Disclosure title={`Past entries (${earlier.length})`}>
          <div className="space-y-3">
            {earlier.map((entry) => (
              <JournalCoachingCard
                key={entry.id}
                entry={entry}
                savingPhraseKey={savingPhraseKey}
                savedPhraseKeys={savedPhraseKeys}
                onSaveTakeaway={handleSaveTakeawayToFlashcards}
              />
            ))}
          </div>
        </Disclosure>
      ) : null}
    </section>
  );
}

interface JournalCoachingCardProps {
  entry: JournalEntryDto;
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
  savingPhraseKey,
  savedPhraseKeys,
  onSaveTakeaway,
}: JournalCoachingCardProps) {
  return (
    <Card>
      <CardContent className="space-y-4 p-4 sm:p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span className="font-medium">You said</span>
            <span>{formatEntryDate(entry.createdAt)}</span>
          </div>
          <EnText as="p" className="text-sm text-ink-muted">
            {entry.entryText}
          </EnText>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-primary">Better</span>
            <AudioButton
              text={entry.correctedText}
              size="sm"
              label=""
              ariaLabel="Listen to the better version"
            />
          </div>
          <InteractiveText
            text={entry.correctedText}
            sourceType="journal"
            className="space-y-1 text-base leading-relaxed text-ink"
          />
        </div>

        <ArText as="p" className="text-sm text-ink-muted">
          {entry.feedbackAr}
        </ArText>

        {entry.keyTakeaways.length > 0 ? (
          <ul className="divide-y divide-border border-t border-border">
            {entry.keyTakeaways.map((takeaway, idx) => {
              const key = `${entry.id}::${takeaway.phrase.toLowerCase()}`;
              const isSaving = savingPhraseKey === key;
              const isSaved = savedPhraseKeys.has(key);
              return (
                <li key={`${entry.id}-tk-${idx}`} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <EnText className="block text-sm font-semibold text-ink">{takeaway.phrase}</EnText>
                    <ArText as="p" className="text-left text-sm text-ink-muted">
                      {takeaway.meaningAr}
                    </ArText>
                  </div>
                  <Button
                    variant={isSaved ? "ghost" : "soft"}
                    size="sm"
                    className="shrink-0"
                    aria-label={isSaved ? `${takeaway.phrase} is in your review` : `Add ${takeaway.phrase} to review`}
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
                      <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    ) : isSaved ? (
                      <Check className="size-3.5 text-success" aria-hidden="true" />
                    ) : (
                      <BookmarkPlus className="size-3.5" aria-hidden="true" />
                    )}
                    {isSaved ? "In your review" : "Add to review"}
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
