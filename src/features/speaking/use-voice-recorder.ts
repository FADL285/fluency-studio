import * as React from "react";
import { toast } from "sonner";
import { takeSound } from "@/lib/media/one-sound";

const MIME_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
/** Shorter than this is a slip of the finger, not a word. */
const MIN_MS = 700;

export interface Recording {
  blob: Blob;
  url: string;
}

/** What stopped the learner from recording. `short`: tapped twice before saying anything. */
export type RecorderProblem = "unsupported" | "blocked" | "short";

/** The recording as the API takes it. */
export function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split("base64,")[1] ?? "");
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the recording."));
    reader.readAsDataURL(blob);
  });
}

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

/**
 * Records one take at a time and plays it back. The microphone closes when the take ends, when
 * `maxSeconds` pass and when the component goes away, also if it is only allowed after that.
 */
export function useVoiceRecorder(maxSeconds: number, onRecorded: (recording: Recording) => void) {
  const [recording, setRecording] = React.useState<Recording | null>(null);
  const [isRecording, setIsRecording] = React.useState(false);
  const [seconds, setSeconds] = React.useState(0);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [problem, setProblem] = React.useState<RecorderProblem | null>(null);

  /** Ends the take in progress; `keep` says whether its sound is wanted. */
  const endTakeRef = React.useRef<((keep: boolean) => void) | null>(null);
  /** Goes up with every take and when the page is left, so a late microphone or sound is dropped. */
  const takeRef = React.useRef(0);
  const urlRef = React.useRef<string | null>(null);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);

  const stopPlaying = React.useCallback(() => {
    audioRef.current?.pause();
    audioRef.current = null;
    setIsPlaying(false);
  }, []);

  /** Drops the take, recorded or in progress. */
  const discard = React.useCallback(() => {
    takeRef.current += 1;
    endTakeRef.current?.(false);
    stopPlaying();
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setRecording(null);
    setProblem(null);
  }, [stopPlaying]);

  React.useEffect(() => discard, [discard]);

  const start = async () => {
    discard();
    const take = takeRef.current;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setProblem("unsupported");
      return;
    }

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (takeRef.current !== take) {
        stopTracks(stream);
        return;
      }
      const mimeType = MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const microphone = stream;
      const chunks: Blob[] = [];
      const startedAt = Date.now();
      let wanted = true;

      const timer = setInterval(() => {
        const passed = Math.floor((Date.now() - startedAt) / 1000);
        setSeconds(passed);
        if (passed >= maxSeconds) endTakeRef.current?.(true);
      }, 250);
      const close = () => {
        clearInterval(timer);
        stopTracks(microphone);
        endTakeRef.current = null;
        setIsRecording(false);
      };
      recorder.ondataavailable = ({ data }) => {
        if (data.size > 0) chunks.push(data);
      };
      // Also runs when the microphone is unplugged or taken by a call.
      recorder.onstop = () => {
        // A late event of an old take must not touch the one that replaced it.
        if (takeRef.current !== take) return;
        if (endTakeRef.current) close();
        if (!wanted) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || "audio/webm" });
        if (blob.size === 0 || Date.now() - startedAt < MIN_MS) {
          setProblem("short");
          return;
        }
        const next = { blob, url: URL.createObjectURL(blob) };
        urlRef.current = next.url;
        setRecording(next);
        onRecorded(next);
      };
      endTakeRef.current = (keep) => {
        wanted = keep;
        close();
        if (recorder.state !== "inactive") recorder.stop();
      };
      recorder.start();
      setSeconds(0);
      setIsRecording(true);
    } catch {
      if (stream) stopTracks(stream);
      if (takeRef.current !== take) return;
      endTakeRef.current?.(false);
      setProblem("blocked");
    }
  };

  const stop = () => endTakeRef.current?.(true);

  const togglePlayback = async () => {
    if (!recording) return;
    if (audioRef.current) {
      stopPlaying();
      return;
    }
    const audio = new Audio(recording.url);
    const failed = () => {
      if (audioRef.current !== audio) return;
      stopPlaying();
      toast.error("Could not play back your recording.");
    };
    takeSound(stopPlaying);
    audioRef.current = audio;
    audio.onended = stopPlaying;
    audio.onerror = failed;
    setIsPlaying(true);
    await audio.play().catch(failed);
  };

  return { recording, isRecording, seconds, isPlaying, problem, start, stop, discard, togglePlayback };
}
