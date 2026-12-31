"use client";

import * as React from "react";
import { ArrowRight, Check, Mic, Volume2, X } from "lucide-react";
import { toast } from "sonner";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Button } from "@/components/ui/button";
import { speak, stopSpeaking } from "@/lib/speech/device-voice";
import { listeningRound } from "@/lib/speaking/sound-rounds";
import type { SoundPair } from "@/lib/speaking/types";
import { cn } from "@/lib/utils";

/** Slower than normal speech, so the first and last sound of a lone word can be heard. */
const WORD_RATE = 0.8;

/** Hear one word of a pair and pick which it was. Free: the device voice reads, no AI. */
export function PairListening({ pairs, onDone }: { pairs: SoundPair[]; onDone: () => void }) {
  const [round, setRound] = React.useState(() => listeningRound(pairs));
  const [index, setIndex] = React.useState(0);
  const [heard, setHeard] = React.useState(false);
  const [picked, setPicked] = React.useState<string | null>(null);
  const [right, setRight] = React.useState(0);
  const question = round[index];
  const finished = index >= round.length;

  React.useEffect(() => stopSpeaking, []);

  // Called from the tap itself: iOS blocks speech that starts later.
  const play = (word: string) => {
    const failed = () => toast.error("Audio playback failed on this device.");
    const started = speak(word, {
      accent: "US",
      rate: WORD_RATE,
      onStart: () => setHeard(true),
      onDone: (outcome) => {
        if (outcome === "failed") failed();
      },
    });
    if (!started) failed();
  };

  const pick = (word: string) => {
    setPicked(word);
    if (word === question.answer) setRight((count) => count + 1);
  };

  const next = () => {
    const following = round[index + 1];
    setIndex(index + 1);
    setPicked(null);
    setHeard(false);
    if (following) play(following.answer);
  };

  const again = () => {
    const fresh = listeningRound(pairs);
    setRound(fresh);
    setIndex(0);
    setRight(0);
    setHeard(false);
    play(fresh[0].answer);
  };

  if (finished) {
    return (
      <div className="space-y-4 text-center">
        <p role="status" className="font-display text-xl font-semibold text-ink">
          {right} of {round.length} right
        </p>
        <ArText as="p" className="text-center text-sm text-ink-muted">
          {right === round.length ? "ودنك شاطرة! دلوقتي قولهم إنت." : "كل ما تسمع الفرق أكتر، نطقه بيبقى أسهل."}
        </ArText>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="outline" onClick={again}>
            Listen again
          </Button>
          <Button onClick={onDone}>
            <Mic className="size-4" aria-hidden="true" />
            Now say them
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-ink">Which word do you hear?</p>
        <span className="text-xs text-ink-muted tabular-nums">
          {index + 1} / {round.length}
        </span>
      </div>

      <div className="flex justify-center">
        <Button
          size="lg"
          variant={heard ? "outline" : "primary"}
          aria-label={heard ? "Play the word again" : "Play the word"}
          className="size-16 rounded-full p-0"
          onClick={() => play(question.answer)}
        >
          <Volume2 className="size-6" aria-hidden="true" />
        </Button>
      </div>

      <div role="group" aria-label="Which word do you hear?" className="grid grid-cols-2 gap-2">
        {question.options.map((word) => {
          const isAnswer = picked !== null && word === question.answer;
          const isMiss = picked === word && word !== question.answer;
          return (
            <button
              key={word}
              type="button"
              disabled={!heard || picked !== null}
              onClick={() => pick(word)}
              className={cn(
                "flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-surface px-2 text-lg font-semibold text-ink transition-colors enabled:hover:border-primary enabled:hover:bg-primary-soft disabled:cursor-default",
                !heard && "opacity-50",
                isAnswer && "border-success bg-success-soft",
                isMiss && "border-danger bg-danger-soft",
              )}
            >
              <EnText>{word}</EnText>
              {isAnswer ? <Check className="size-4 text-success" aria-hidden="true" /> : null}
              {isMiss ? <X className="size-4 text-danger" aria-hidden="true" /> : null}
            </button>
          );
        })}
      </div>

      <div aria-live="polite">
        {picked !== null ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-ink">
              {picked === question.answer ? "Right!" : "It was"} <EnText className="font-semibold">{question.answer}</EnText>
            </p>
            <div className="flex items-center gap-2">
              {question.options.map((word) => (
                <AudioButton key={word} text={word} label={word} size="sm" />
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {picked !== null ? (
        <Button className="w-full" onClick={next}>
          {index + 1 < round.length ? "Next" : "See the result"}
          <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      ) : (
        <Button variant="ghost" className="w-full text-ink-muted" onClick={onDone}>
          Skip to speaking
        </Button>
      )}
    </div>
  );
}
