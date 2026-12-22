"use client";

import * as React from "react";
import { toast } from "sonner";
import { Loader2, Volume2 } from "lucide-react";
import { speak, stopSpeaking } from "@/lib/speech/device-voice";
import type { AccentPreference } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

export interface AudioButtonProps {
  text: string;
  accent?: AccentPreference;
  label?: string;
  size?: "sm" | "md";
  variant?: "soft" | "outline" | "ghost";
  className?: string;
  /** Overrides the screen-reader name, e.g. to keep a listening card's answer hidden. */
  ariaLabel?: string;
}

export function AudioButton({
  text,
  accent = "US",
  label,
  size = "md",
  variant = "soft",
  className,
  ariaLabel,
}: AudioButtonProps) {
  const [playing, setPlaying] = React.useState(false);
  const playingRef = React.useRef(false);

  const updatePlaying = (next: boolean) => {
    playingRef.current = next;
    setPlaying(next);
  };

  // Leaving the page stops this button's own audio, never another button's.
  React.useEffect(
    () => () => {
      if (playingRef.current) stopSpeaking();
    },
    [],
  );

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();

    if (playing) {
      stopSpeaking();
      return;
    }

    const cleanText = text.trim();
    if (!cleanText) return;

    const started = speak(cleanText, {
      accent,
      rate: 0.96,
      onDone: (outcome) => {
        updatePlaying(false);
        if (outcome === "failed") {
          toast.error("Audio playback failed on this device.");
        }
      },
    });
    if (started) {
      updatePlaying(true);
    } else {
      toast.error("Pronunciation audio is unavailable in this browser.");
    }
  };

  const buttonLabel = label ?? `${accent} audio`;
  const accessibleName = ariaLabel ?? `Play ${accent} pronunciation for ${text}`;

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={accessibleName}
      aria-pressed={playing}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border font-medium transition-colors select-none",
        size === "sm"
          ? "min-h-9 px-2.5 py-1 text-xs [@media(pointer:coarse)]:min-h-11"
          : "min-h-10 px-3 py-1.5 text-xs [@media(pointer:coarse)]:min-h-11",
        variant === "soft" &&
          "border-primary/25 bg-primary-soft text-primary hover:bg-primary/15",
        variant === "outline" &&
          "border-border-strong bg-surface text-ink hover:bg-surface-muted",
        variant === "ghost" &&
          "border-transparent bg-transparent text-ink-muted hover:bg-surface-muted hover:text-ink",
        playing && "border-primary bg-primary text-primary-foreground",
        className,
      )}
    >
      {status === "loading" ? (
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
      ) : playing ? (
        <span className="inline-flex h-3.5 items-end gap-0.5" aria-hidden="true">
          <span
            data-playing="true"
            className="audio-wave-bar h-3 w-0.5 rounded-full bg-current"
          />
          <span
            data-playing="true"
            className="audio-wave-bar h-3.5 w-0.5 rounded-full bg-current [animation-delay:150ms]"
          />
          <span
            data-playing="true"
            className="audio-wave-bar h-2.5 w-0.5 rounded-full bg-current [animation-delay:300ms]"
          />
        </span>
      ) : (
        <Volume2 className="size-3.5 shrink-0" aria-hidden="true" />
      )}
      {label !== "" ? <span>{buttonLabel}</span> : null}
    </button>
  );
}
