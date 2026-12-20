"use client";

import * as React from "react";
import { toast } from "sonner";
import { Loader2, Volume2 } from "lucide-react";
import type { AccentPreference } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

let activeAudioStopper: (() => void) | null = null;

function stopActivePlayback() {
  if (activeAudioStopper) {
    activeAudioStopper();
    activeAudioStopper = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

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
  const [status, setStatus] = React.useState<"idle" | "loading" | "playing">(
    "idle",
  );
  const abortRef = React.useRef<AbortController | null>(null);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = React.useRef<string | null>(null);

  const cleanupPlayback = React.useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }

    setStatus("idle");
  }, []);

  React.useEffect(() => {
    return () => {
      if (activeAudioStopper === cleanupPlayback) {
        activeAudioStopper = null;
      }
      cleanupPlayback();
    };
  }, [cleanupPlayback]);

  const speakWithSynthesisFallback = React.useCallback((): boolean => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return false;
    }

    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    const targetLang = accent === "UK" ? "en-GB" : "en-US";
    utterance.lang = targetLang;
    utterance.rate = 0.96;

    const voices = synth.getVoices();
    const preferredVoice =
      voices.find((v) =>
        v.lang.toLowerCase().startsWith(targetLang.toLowerCase()),
      ) ?? voices.find((v) => v.lang.toLowerCase().startsWith("en"));

    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }

    activeAudioStopper = () => {
      synth.cancel();
      setStatus("idle");
    };

    utterance.onend = () => {
      if (activeAudioStopper) activeAudioStopper = null;
      setStatus("idle");
    };
    utterance.onerror = () => {
      if (activeAudioStopper) activeAudioStopper = null;
      setStatus("idle");
    };

    setStatus("playing");
    synth.speak(utterance);
    return true;
  }, [accent, text]);

  const handleClick = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();

    if (status === "playing" || status === "loading") {
      stopActivePlayback();
      cleanupPlayback();
      return;
    }

    const cleanText = text.trim();
    if (!cleanText) return;

    stopActivePlayback();
    setStatus("loading");

    const controller = new AbortController();
    abortRef.current = controller;
    activeAudioStopper = cleanupPlayback;

    try {
      const response = await fetch(
        `/api/tts?text=${encodeURIComponent(cleanText)}&accent=${encodeURIComponent(accent)}`,
        { signal: controller.signal },
      );

      if (!response.ok) {
        throw new Error(`TTS HTTP ${response.status}`);
      }

      const contentType = response.headers.get("content-type") ?? "";
      if (contentType.includes("application/json")) {
        throw new Error("TTS returned JSON instead of audio");
      }

      const blob = await response.blob();
      if (blob.size === 0) {
        throw new Error("Empty TTS audio payload");
      }

      if (controller.signal.aborted) return;

      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;

      const audio = new Audio(url);
      audioRef.current = audio;

      audio.onended = () => {
        if (activeAudioStopper === cleanupPlayback) {
          activeAudioStopper = null;
        }
        cleanupPlayback();
      };
      audio.onerror = () => {
        cleanupPlayback();
        if (!speakWithSynthesisFallback()) {
          toast.error("Audio playback failed on this device.");
        }
      };

      setStatus("playing");
      await audio.play();
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        cleanupPlayback();
        return;
      }

      cleanupPlayback();
      if (!speakWithSynthesisFallback()) {
        toast.error("Pronunciation audio is unavailable in this browser.");
      }
    }
  };

  const buttonLabel = label ?? `${accent} audio`;
  const accessibleName = ariaLabel ?? `Play ${accent} pronunciation for ${text}`;

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={accessibleName}
      aria-pressed={status === "playing"}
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
        status === "playing" && "border-primary bg-primary text-primary-foreground",
        className,
      )}
    >
      {status === "loading" ? (
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
      ) : status === "playing" ? (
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
