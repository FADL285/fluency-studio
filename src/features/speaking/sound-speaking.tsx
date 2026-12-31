"use client";

import * as React from "react";
import { ArrowRight, Check, Loader2, Mic, Play, RotateCcw, Square, X } from "lucide-react";
import { toast } from "sonner";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Button } from "@/components/ui/button";
import { useVoiceRecorder, type Recording, type RecorderProblem } from "@/features/speaking/use-voice-recorder";
import { sayPrompt } from "@/lib/speaking/sound-rounds";
import type { SoundCheckDto, WeakSoundRecordDto } from "@/lib/speaking/types";
import { stopSpeaking } from "@/lib/speech/device-voice";
import { cn } from "@/lib/utils";

/** Enough for the longest drill sentence, and small enough to send. */
const MAX_SECONDS = 20;

const OWN_SCORES = [
  { label: "Not yet", hintAr: "محتاجة تدريب", score: 70 },
  { label: "Clear", hintAr: "واضحة", score: 84 },
  { label: "Perfect", hintAr: "مظبوطة", score: 95 },
];

const PROBLEMS: Record<RecorderProblem, string> = {
  unsupported: "This browser can't record. Say it out loud, then choose how it sounded.",
  blocked: "The microphone is blocked. Say it out loud, then choose how it sounded.",
  short: "That was too short. Tap once, say it, then tap again.",
};

/** `silent` is a recording without words: only a new one helps. */
type CheckState =
  | { status: "idle" | "checking" }
  | { status: "done"; check: SoundCheckDto }
  | { status: "failed"; error: string; silent: boolean };

interface Answer {
  check?: SoundCheckDto;
  weakSounds?: WeakSoundRecordDto[];
  error?: string;
  silent?: boolean;
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split("base64,")[1] ?? "");
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the recording."));
    reader.readAsDataURL(blob);
  });
}

/** Throws when the server gave no answer of its own. Then, and only then, the try may be saved. */
async function post(url: string, body: object): Promise<Answer> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const answer = ((await response.json().catch(() => null)) ?? {}) as Answer;
  if (!answer.weakSounds && typeof answer.error !== "string") throw new Error("No answer from the server.");
  return answer;
}

function CheckResult({ check }: { check: SoundCheckDto }) {
  const right = check.words.filter((word) => word.right).length;
  return (
    <div role="status" className="space-y-3">
      <p className="font-display text-lg font-semibold text-ink">
        {right === check.words.length ? "All clear!" : `${right} of ${check.words.length} clear`}
      </p>
      <ul className="space-y-2">
        {check.words.map(({ word, right: isRight, heardAs }, i) => (
          <li key={`${i}-${word}`} className="flex min-h-11 items-center gap-2">
            {isRight ? (
              <Check className="size-5 shrink-0 text-success" aria-label="Clear" />
            ) : (
              <X className="size-5 shrink-0 text-danger" aria-label="Not clear yet" />
            )}
            <span className="min-w-0 flex-1 text-base text-ink">
              <EnText className="font-semibold">{word}</EnText>
              {isRight ? null : (
                <span className="text-sm text-ink-muted">
                  {" "}
                  {heardAs ? (
                    <>
                      sounded like <EnText className="font-medium text-ink">{heardAs}</EnText>
                    </>
                  ) : (
                    "was not clear"
                  )}
                </span>
              )}
            </span>
            {isRight ? null : <AudioButton text={word} size="sm" label="" className="shrink-0" />}
          </li>
        ))}
      </ul>
      {check.tipAr ? (
        <ArText as="p" className="text-sm text-ink">
          {check.tipAr}
        </ArText>
      ) : null}
    </div>
  );
}

export interface SoundSpeakingProps {
  sound: WeakSoundRecordDto;
  /** The sounds after a saved try, also when the drill was closed before the answer came. */
  onSaved: (sounds: WeakSoundRecordDto[]) => void;
  /** The learner judged the try, which ends the drill. */
  onRated: (sounds: WeakSoundRecordDto[]) => void;
}

/** Say the words or the sentence, and the AI answers which ones came out right. */
export function SoundSpeaking({ sound, onSaved, onRated }: SoundSpeakingProps) {
  const [turn, setTurn] = React.useState(0);
  const [prompt, setPrompt] = React.useState(() => sayPrompt(sound, 0));
  const [state, setState] = React.useState<CheckState>({ status: "idle" });
  const [rating, setRating] = React.useState(false);
  /**
   * Set when the answer to this try got lost: the practice date the page knew then. The try may be
   * saved, so sending it again says this date and does not count twice. A refusal saves nothing.
   */
  const [retryAfter, setRetryAfter] = React.useState<string | null | undefined>();

  /** The drill is still open: a rating that arrives later must not close another one. */
  const openRef = React.useRef(true);

  React.useEffect(() => {
    openRef.current = true;
    return () => {
      openRef.current = false;
    };
  }, []);

  const answerLost = () => setRetryAfter((known) => (known === undefined ? sound.lastPracticedAt : known));

  const check = async ({ blob }: Recording, again?: string | null) => {
    setState({ status: "checking" });
    try {
      const body = { id: sound.id, said: prompt, audioBase64: await toBase64(blob), mimeType: blob.type, retryAfter: again };
      const answer = await post("/api/speaking/sound-check", body);
      if (answer.check && answer.weakSounds) {
        setState({ status: "done", check: answer.check });
        onSaved(answer.weakSounds);
      } else {
        setState({
          status: "failed",
          error: answer.error ?? "Could not check your recording. Try again.",
          silent: answer.silent ?? false,
        });
      }
    } catch {
      answerLost();
      setState({ status: "failed", error: "Could not send your recording. Check your connection.", silent: false });
    }
  };

  const recorder = useVoiceRecorder(MAX_SECONDS, (recording) => void check(recording));
  const { recording, isRecording, problem } = recorder;
  const listenClass = cn("shrink-0", isRecording && "invisible");
  const checking = state.status === "checking";
  const allClear = state.status === "done" && state.check.score === 100;
  const cannotCheck = problem === "unsupported" || problem === "blocked" || (state.status === "failed" && !state.silent);

  const record = () => {
    // The microphone must hear the learner, not the device reading the word.
    stopSpeaking();
    setRetryAfter(undefined);
    setState({ status: "idle" });
    void recorder.start();
  };

  const next = () => {
    setRetryAfter(undefined);
    recorder.discard();
    setState({ status: "idle" });
    setTurn(turn + 1);
    setPrompt(sayPrompt(sound, turn + 1));
  };

  const rate = async (score: number) => {
    setRating(true);
    try {
      const { weakSounds, error } = await post("/api/speaking/weak-sounds", { id: sound.id, score, retryAfter });
      if (weakSounds) {
        if (openRef.current) onRated(weakSounds);
        else onSaved(weakSounds);
        return;
      }
      toast.error(error);
    } catch {
      answerLost();
      toast.error("Could not save this drill. Check your connection.");
    }
    setRating(false);
  };

  return (
    <div className="space-y-4">
      {state.status === "done" ? null : (
        <p className="text-sm font-medium text-ink">
          {prompt.kind === "words" ? "Say these words, one by one" : "Read this sentence"}
        </p>
      )}

      {state.status === "done" ? (
        <CheckResult check={state.check} />
      ) : prompt.kind === "words" ? (
        <ol className="grid grid-cols-2 gap-2">
          {prompt.words.map((word, i) => (
            <li
              key={word}
              className="flex min-h-14 items-center justify-between gap-2 rounded-xl border border-border py-1.5 pr-1.5 pl-3"
            >
              <span className="min-w-0 text-lg font-semibold text-ink">
                <span className="mr-1.5 text-xs font-normal text-ink-muted">{i + 1}</span>
                <EnText>{word}</EnText>
              </span>
              <AudioButton text={word} size="sm" label="" className={listenClass} />
            </li>
          ))}
        </ol>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <InteractiveText
            text={prompt.sentence}
            sourceType="weak_sound_drill"
            className="min-w-0 text-lg leading-relaxed text-ink [&_p]:m-0"
          />
          <AudioButton text={prompt.sentence} size="sm" label="" className={listenClass} />
        </div>
      )}

      {problem || state.status === "failed" ? (
        <p role="status" className="rounded-xl bg-accent-soft px-3 py-2 text-sm text-accent-ink">
          {problem ? PROBLEMS[problem] : state.status === "failed" ? state.error : null}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {isRecording ? (
          <Button variant="danger" size="lg" className="flex-1" onClick={recorder.stop}>
            <Square className="size-4" aria-hidden="true" />
            Stop ({recorder.seconds}s)
          </Button>
        ) : (
          <Button
            variant={allClear ? "outline" : "primary"}
            size="lg"
            className="flex-1"
            disabled={checking || rating}
            onClick={record}
          >
            {checking ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Mic className="size-4" aria-hidden="true" />
            )}
            {checking ? "Listening to you…" : recording || state.status === "done" ? "Record again" : "Record yourself"}
          </Button>
        )}
        {recording && !isRecording ? (
          <Button variant="outline" size="lg" className="flex-1" onClick={() => void recorder.togglePlayback()}>
            {recorder.isPlaying ? (
              <Square className="size-4" aria-hidden="true" />
            ) : (
              <Play className="size-4" aria-hidden="true" />
            )}
            {recorder.isPlaying ? "Stop" : "Hear yourself"}
          </Button>
        ) : null}
        {recording && state.status === "failed" && !state.silent ? (
          <Button variant="outline" size="lg" disabled={rating} onClick={() => void check(recording, retryAfter)}>
            <RotateCcw className="size-4" aria-hidden="true" />
            Check again
          </Button>
        ) : null}
      </div>

      {cannotCheck && !isRecording && !checking ? (
        <div role="group" aria-label="How did it sound?" className="space-y-2">
          <p className="text-sm font-medium text-ink">How did it sound?</p>
          <div className="grid grid-cols-3 gap-2">
            {OWN_SCORES.map((option) => (
              <button
                key={option.score}
                type="button"
                disabled={rating}
                onClick={() => void rate(option.score)}
                className="min-h-14 cursor-pointer rounded-xl border border-border bg-surface px-2 py-2 text-center transition-colors hover:border-primary hover:bg-primary-soft disabled:cursor-default disabled:opacity-50"
              >
                <span className="block text-sm font-semibold text-ink">{option.label}</span>
                <ArText className="block text-center text-xs text-ink-muted">{option.hintAr}</ArText>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <Button
        variant={allClear ? "primary" : "ghost"}
        className="w-full"
        disabled={isRecording || checking || rating}
        onClick={next}
      >
        {state.status === "done" ? "Next" : "Try something else"}
        <ArrowRight className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );
}
