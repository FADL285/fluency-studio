"use client";

import * as React from "react";
import { toast } from "sonner";
import { takeSound } from "@/lib/media/one-sound";
import { lessonDurationSec, lineAt, playbackSource, readYoutubeMessage } from "@/lib/media/playback";
import type { MediaItemDto } from "@/lib/media/types";
import { speak, stopSpeaking } from "@/lib/speech/device-voice";
import { useListeningTime } from "./use-listening-time";

export const YOUTUBE_ORIGIN = "https://www.youtube-nocookie.com";
const YT_ENDED = 0;
const YT_PLAYING = 1;
const YT_PAUSED = 2;

const TICK_MS = 250;
/** A video that hasn't started by then needs a tap on the video itself (some phones insist on it). */
const VIDEO_START_MS = 6_000;
/** How long the last line may run over its time. Some browsers never say that a voice has finished. */
const LAST_LINE_EXTRA_MS = 20_000;

/**
 * Plays one media lesson. Only one thing is heard at a time: the video, the episode, or the device
 * voice reading the lines (see `playbackSource`). The clock follows the recording itself; only
 * lines read by the voice run on a clock of our own. Also counts the time heard toward the goal.
 */
export function useMediaPlayer(item: MediaItemDto) {
  const { segments } = item;
  const source = playbackSource(item);
  const accent = item.accent === "UK" ? "UK" : "US";

  /** Playing, or about to: a recording takes a moment to start. */
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [speed, setSpeedState] = React.useState(1);
  const [currentTimeSec, setCurrentTimeSec] = React.useState(0);
  const [recordingSec, setRecordingSec] = React.useState<number | null>(null);

  // What is really heard, for the daily goal: isPlaying alone would count a failed load.
  const [voiceOn, setVoiceOn] = React.useState(false);
  const [audioOn, setAudioOn] = React.useState(false);
  const [videoOn, setVideoOn] = React.useState(false);
  /** The device voice was heard since Play was pressed. */
  const [lessonHeard, setLessonHeard] = React.useState(false);
  // A lesson read by the device voice has short gaps between lines; they are part of the lesson.
  const hasLinesLeft = currentTimeSec < (segments.at(-1)?.endSec ?? 0);
  const readingLesson = source === "voice" && isPlaying && lessonHeard && hasLinesLeft;
  useListeningTime(item.id, readingLesson || voiceOn || audioOn || videoOn);

  const iframeRef = React.useRef<HTMLIFrameElement>(null);
  const audioRef = React.useRef<HTMLAudioElement>(null);
  const timeRef = React.useRef(0);
  const speakingRef = React.useRef(false);
  const spokenLineRef = React.useRef<number | null>(null);
  const videoReadyRef = React.useRef(false);
  const videoPlayingRef = React.useRef(false);
  /** Play was pressed and the video hasn't started yet. */
  const videoStartRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Until then, a video that starts was asked to before the learner chose something else. */
  const ignoreStartUntilRef = React.useRef(0);

  const totalDurationSec = recordingSec ?? lessonDurationSec(item);

  const moveClock = React.useCallback((sec: number) => {
    timeRef.current = sec;
    setCurrentTimeSec(sec);
  }, []);

  const commandVideo = React.useCallback((func: string, args: unknown[] = []) => {
    iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");
  }, []);

  const cancelVideoStart = React.useCallback(() => {
    if (videoStartRef.current) clearTimeout(videoStartRef.current);
    videoStartRef.current = null;
  }, []);

  const pauseRecording = React.useCallback(() => {
    if (videoStartRef.current) ignoreStartUntilRef.current = Date.now() + VIDEO_START_MS;
    cancelVideoStart();
    audioRef.current?.pause();
    commandVideo("pauseVideo");
  }, [cancelVideoStart, commandVideo]);

  const stop = React.useCallback(() => {
    pauseRecording();
    stopSpeaking();
    spokenLineRef.current = null;
    setLessonHeard(false);
    setIsPlaying(false);
  }, [pauseRecording]);

  React.useEffect(() => stop, [stop]);

  /** Reads one line aloud. Anything recorded is paused first. */
  const readLine = React.useCallback(
    (text: string) => {
      takeSound(stop);
      pauseRecording();
      if (source !== "voice") setIsPlaying(false);
      const line = text.trim();
      if (!line) {
        stopSpeaking();
        return;
      }
      const onFailure = () => {
        toast.error("Audio playback failed on this device.", { id: "segment-audio" });
        // The lesson would move on in silence.
        stop();
      };
      const started = speak(line, {
        accent,
        rate: speed,
        onStart: () => {
          setVoiceOn(true);
          setLessonHeard(true);
        },
        onDone: (outcome) => {
          speakingRef.current = false;
          setVoiceOn(false);
          if (outcome === "failed") onFailure();
        },
      });
      speakingRef.current = started;
      if (!started) onFailure();
    },
    [accent, pauseRecording, source, speed, stop],
  );

  // The embedded player reports its state only after it is asked to, once it has loaded.
  React.useEffect(() => {
    if (!item.youtubeVideoId) return;
    const ask = setInterval(() => {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: "listening", id: item.id, channel: "widget" }),
        "*",
      );
    }, 500);
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== YOUTUBE_ORIGIN || event.source !== iframeRef.current?.contentWindow) return;
      clearInterval(ask);
      if (!videoReadyRef.current) {
        videoReadyRef.current = true;
        // Play was pressed while the video was still loading.
        if (videoStartRef.current) commandVideo("playVideo");
      }
      const { playerState, timeSec, durationSec } = readYoutubeMessage(event.data);
      if (playerState !== null) {
        // Only a start counts: a message sent just before a pause still says "playing".
        const started = playerState === YT_PLAYING && !videoPlayingRef.current;
        // It started and was paused again: the next start is a new one.
        if (videoPlayingRef.current && playerState === YT_PAUSED) ignoreStartUntilRef.current = 0;
        videoPlayingRef.current = playerState === YT_PLAYING;
        setVideoOn(videoPlayingRef.current);
        if (started && Date.now() < ignoreStartUntilRef.current) {
          commandVideo("pauseVideo");
        } else if (started) {
          cancelVideoStart();
          takeSound(stop);
          // It may be the video's own button, while the voice was reading.
          stopSpeaking();
          spokenLineRef.current = null;
          setIsPlaying(source === "video");
        }
      }
      if (source !== "video") return;
      if (playerState === YT_ENDED || (playerState === YT_PAUSED && !videoStartRef.current)) setIsPlaying(false);
      if (timeSec !== null) moveClock(timeSec);
      if (durationSec) setRecordingSec(durationSec);
    };
    window.addEventListener("message", onMessage);
    return () => {
      clearInterval(ask);
      videoReadyRef.current = false;
      videoPlayingRef.current = false;
      window.removeEventListener("message", onMessage);
    };
  }, [cancelVideoStart, commandVideo, item.id, item.youtubeVideoId, moveClock, source, stop]);

  // The clock of a lesson read by the device voice.
  React.useEffect(() => {
    if (!isPlaying || source !== "voice") return;
    const readFrom = (sec: number) => {
      const line = lineAt(segments, sec);
      if (!segments[line] || line === spokenLineRef.current) return;
      spokenLineRef.current = line;
      readLine(segments[line].textEn);
    };
    readFrom(timeRef.current);
    let extraMs = 0;
    const timer = setInterval(() => {
      const next = timeRef.current + (TICK_MS / 1000) * speed;
      // A slow voice finishes its line before the next one starts.
      if (speakingRef.current && lineAt(segments, next) !== spokenLineRef.current) return;
      if (next >= totalDurationSec) {
        // The last line is still being read.
        if (speakingRef.current && (extraMs += TICK_MS) < LAST_LINE_EXTRA_MS) return;
        stop();
        moveClock(0);
        return;
      }
      moveClock(next);
      readFrom(next);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [isPlaying, moveClock, readLine, segments, source, speed, stop, totalDurationSec]);

  const failEpisode = () => {
    stop();
    toast.error("This episode didn't load. Tap a line to hear it instead.", { id: "segment-audio" });
  };

  const play = () => {
    takeSound(stop);
    stopSpeaking();
    setIsPlaying(true);
    if (source === "audio" && audioRef.current) {
      audioRef.current.playbackRate = speed;
      audioRef.current.play().catch((error: unknown) => {
        // Paused again before it could start: not a failure.
        if (error instanceof DOMException && error.name === "AbortError") return;
        failEpisode();
      });
    }
    if (source === "video") {
      cancelVideoStart();
      ignoreStartUntilRef.current = 0;
      videoStartRef.current = setTimeout(() => {
        videoStartRef.current = null;
        setIsPlaying(false);
        toast.info("Press play on the video itself, or tap a line to hear it.", { id: "segment-audio" });
      }, VIDEO_START_MS);
      commandVideo("setPlaybackRate", [speed]);
      commandVideo("playVideo");
    }
  };

  const seek = (sec: number) => {
    const next = Math.max(0, Math.min(totalDurationSec, sec));
    moveClock(next);
    if (source === "audio" && audioRef.current) audioRef.current.currentTime = next;
    if (source === "video") commandVideo("seekTo", [next, true]);
    if (source === "voice" && isPlaying) {
      const line = lineAt(segments, next);
      spokenLineRef.current = line;
      if (segments[line]) readLine(segments[line].textEn);
    }
  };

  return {
    source,
    isPlaying,
    currentTimeSec,
    totalDurationSec,
    activeLine: lineAt(segments, currentTimeSec),
    speed,
    toggle: () => (isPlaying ? stop() : play()),
    stop,
    rewind: () => seek(timeRef.current - 5),
    setSpeed: (next: number) => {
      setSpeedState(next);
      if (audioRef.current) audioRef.current.playbackRate = next;
      commandVideo("setPlaybackRate", [next]);
    },
    /** Reads one line on its own: the lesson doesn't go on after it. */
    readLine: (text: string) => {
      stop();
      readLine(text);
    },
    /**
     * Reads a line, and the lesson goes on from there when the voice reads it all. A recording
     * stays where it is: pasted text has no exact times in it.
     */
    playLine: (line: number) => {
      const segment = segments[line];
      if (!segment) return;
      if (source === "voice") {
        moveClock(segment.startSec);
        spokenLineRef.current = line;
        setIsPlaying(true);
      }
      readLine(segment.textEn);
    },
    iframeRef,
    audioRef,
    audioProps: {
      onPlaying: () => setAudioOn(true),
      onPause: ({ currentTarget }: React.SyntheticEvent<HTMLAudioElement>) => {
        setAudioOn(false);
        // A phone call or unplugged headphones pause it too. It may be playing again by now.
        if (source === "audio" && currentTarget.paused) setIsPlaying(false);
      },
      onWaiting: () => setAudioOn(false),
      onError: () => {
        setAudioOn(false);
        // Before Play it is only a preload that failed: nothing to tell yet.
        if (isPlaying) failEpisode();
      },
      onTimeUpdate: (event: React.SyntheticEvent<HTMLAudioElement>) => moveClock(event.currentTarget.currentTime),
      onLoadedMetadata: ({ currentTarget }: React.SyntheticEvent<HTMLAudioElement>) => {
        if (Number.isFinite(currentTarget.duration)) setRecordingSec(currentTarget.duration);
      },
      onEnded: () => {
        stop();
        moveClock(0);
      },
    },
  };
}
