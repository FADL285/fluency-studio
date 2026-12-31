"use client";

import * as React from "react";
import type { LiveServerMessage, Session } from "@google/genai";
import { motion, useReducedMotion } from "motion/react";
import {
  ChevronDown,
  Keyboard,
  Loader2,
  Mic,
  Phone,
  PhoneOff,
  Send,
  Sparkles,
  Square,
  Volume2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CoachSettingsSheet } from "@/features/speaking/coach-settings-sheet";
import { PastCorrections } from "@/features/speaking/past-corrections";
import { findPartner, type SpeakingPartner } from "@/features/speaking/personas";
import { PracticePlanCard } from "@/features/speaking/practice-plan-card";
import { SessionReport } from "@/features/speaking/session-report";
import {
  MAX_CONVERSATION_SEC,
  MAX_HISTORY_TURNS,
  type SpeakingCorrectionDto,
  type SpeakingSessionDto,
  type SpeakingTurnMessage,
  type WeakSoundRecordDto,
} from "@/lib/speaking/types";
import { hearLearner, LiveTranscript } from "@/lib/speaking/live-transcript";
import type { AccentPreference } from "@/lib/types/domain";
import { cn } from "@/lib/utils";
import { isLiveIdle } from "@/features/speaking/live-idle";

type LiveConnectionState = "idle" | "connecting" | "connected";

interface CoachMessage extends SpeakingTurnMessage {
  id: string;
  tipAr?: string;
  /** How the learner said it. Only what was spoken aloud can show a weak sound. */
  via?: "live" | "recording" | "typing";
}

/** What one turn sends: typed words, or a recording with the words the browser heard, if any. */
interface TurnPayload {
  userText?: string;
  audioBase64?: string;
  mimeType?: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript?: string;
}

interface SpeechRecognitionResultLike {
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results?: ArrayLike<SpeechRecognitionResultLike>;
}

interface BrowserSpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognitionLike;

const WAVEFORM_BARS = 20;
const IDLE_WAVE_HEIGHTS = Array.from({ length: WAVEFORM_BARS }, (_, i) => {
  const arc = Math.sin((i / (WAVEFORM_BARS - 1)) * Math.PI);
  return 0.18 + arc * 0.22;
});

function greetingFrom(partner: SpeakingPartner): CoachMessage {
  return {
    id: crypto.randomUUID(),
    role: "coach",
    textEn: partner.greeting,
    createdAt: new Date().toISOString(),
  };
}

/** The learner's first reply names the conversation, so finishing it twice saves it once. */
function conversationIdOf(messages: CoachMessage[]): string | undefined {
  return messages.find((message) => message.role === "user")?.id;
}

function formatTimer(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function pickSupportedRecorderMimeType(): string | undefined {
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
      if (typeof reader.result !== "string") {
        reject(new Error("Could not encode audio recording."));
        return;
      }
      const commaIdx = reader.result.indexOf(",");
      resolve(commaIdx >= 0 ? reader.result.slice(commaIdx + 1) : reader.result);
    };
    reader.onerror = () => reject(new Error("Failed to read recorded audio."));
    reader.readAsDataURL(blob);
  });
}

function downsampleToInt16Pcm(
  input: Float32Array,
  inputRate: number,
  outputRate = 16000,
): Int16Array {
  if (inputRate === outputRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const s = Math.max(-1, Math.min(1, input[i] ?? 0));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputRate / outputRate;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const result = new Int16Array(newLength);

  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (
      let i = offsetBuffer;
      i < nextOffsetBuffer && i < input.length;
      i += 1
    ) {
      accum += input[i] ?? 0;
      count += 1;
    }
    const sample = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    result[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }

  return result;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64PcmToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLength = binary.length;
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    const int16 = view.getInt16(i * 2, true);
    float32[i] = int16 / 32768;
  }
  return float32;
}

export interface FinalizedSessionPayload {
  session: SpeakingSessionDto;
  corrections: SpeakingCorrectionDto[];
  detectedWeakSounds: WeakSoundRecordDto[];
}

interface VoiceCoachProps {
  /** Who to talk to first, from a link such as /speak?persona=swe_interviewer. */
  initialPartnerId?: string | null;
  /** Tells the page when a conversation is under way, so nothing on it can drop the conversation. */
  onBusyChange: (busy: boolean) => void;
  onPracticeSounds: () => void;
}

export function VoiceCoach({ initialPartnerId, onBusyChange, onPracticeSounds }: VoiceCoachProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());

  const [partner, setPartner] = React.useState(() => findPartner(initialPartnerId));
  const [accent, setAccent] = React.useState<AccentPreference>(partner.accent);
  const [showText, setShowText] = React.useState(true);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [typing, setTyping] = React.useState(false);

  const [messages, setMessages] = React.useState<CoachMessage[]>(() => [
    {
      id: "starter-coach-turn",
      role: "coach",
      textEn: partner.greeting,
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ]);

  const [draftText, setDraftText] = React.useState("");
  const [submittingTurn, setSubmittingTurn] = React.useState(false);
  /** A recording that didn't get through, kept so the learner doesn't have to say it all again. */
  const [unsentRecording, setUnsentRecording] = React.useState<TurnPayload | null>(null);

  // Push-to-Talk MediaRecorder state
  const [isRecording, setIsRecording] = React.useState(false);
  const [recordingSec, setRecordingSec] = React.useState(0);
  const [waveformLevels, setWaveformLevels] =
    React.useState<number[]>(IDLE_WAVE_HEIGHTS);
  const [micWarning, setMicWarning] = React.useState<string | null>(null);

  // Live Gemini WebSocket state
  const [liveState, setLiveState] =
    React.useState<LiveConnectionState>("idle");
  const [liveNoticeAr, setLiveNoticeAr] = React.useState<
    string | null
  >(null);
  const [liveUserDraft, setLiveUserDraft] = React.useState("");
  const [liveCoachDraft, setLiveCoachDraft] = React.useState("");

  // Session finalize & report state
  /** When the learner began to answer, or null before that: an open page is not practice. */
  const sessionStartRef = React.useRef<number | null>(null);
  const [finalizingSession, setFinalizingSession] = React.useState(false);
  const [report, setReport] = React.useState<FinalizedSessionPayload | null>(null);
  /** Set once this conversation has a report: talking on after it is still the same conversation. */
  const [savedConversationId, setSavedConversationId] = React.useState<string>();

  // Refs for PTT recording
  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const pttStreamRef = React.useRef<MediaStream | null>(null);
  const pttAudioCtxRef = React.useRef<AudioContext | null>(null);
  const pttRafRef = React.useRef<number | null>(null);
  const pttTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const pttChunksRef = React.useRef<BlobPart[]>([]);
  const speechRecRef = React.useRef<BrowserSpeechRecognitionLike | null>(null);
  const speechDraftRef = React.useRef<string>("");
  const pttEpochRef = React.useRef<number>(0);

  // Refs for Live Voice WebSocket + PCM audio
  const liveEpochRef = React.useRef<number>(0);
  const liveSessionRef = React.useRef<Session | null>(null);
  const liveMicStreamRef = React.useRef<MediaStream | null>(null);
  const liveCaptureCtxRef = React.useRef<AudioContext | null>(null);
  const livePlaybackCtxRef = React.useRef<AudioContext | null>(null);
  const liveProcessorRef = React.useRef<ScriptProcessorNode | null>(null);
  const liveRafRef = React.useRef<number | null>(null);
  const nextPlaybackTimeRef = React.useRef<number>(0);
  const liveLastActivityRef = React.useRef<number>(0);
  const liveIdleTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const activeOutputSourcesRef = React.useRef<Set<AudioBufferSourceNode>>(
    new Set(),
  );
  const [liveUser] = React.useState(() => new LiveTranscript());
  const [liveCoach] = React.useState(() => new LiveTranscript());
  const messagesEndRef = React.useRef<HTMLDivElement | null>(null);

  const userTurnsCount = React.useMemo(
    () => messages.filter((m) => m.role === "user").length,
    [messages],
  );

  const cleanupPttResources = React.useCallback(() => {
    pttEpochRef.current += 1;
    if (pttTimerRef.current) {
      clearInterval(pttTimerRef.current);
      pttTimerRef.current = null;
    }
    if (pttRafRef.current !== null) {
      cancelAnimationFrame(pttRafRef.current);
      pttRafRef.current = null;
    }
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      speechRecRef.current = null;
    }
    if (pttStreamRef.current) {
      for (const track of pttStreamRef.current.getTracks()) {
        track.stop();
      }
      pttStreamRef.current = null;
    }
    if (pttAudioCtxRef.current) {
      void pttAudioCtxRef.current.close().catch(() => undefined);
      pttAudioCtxRef.current = null;
    }
    setWaveformLevels(IDLE_WAVE_HEIGHTS);
  }, []);

  const stopLiveAudioPlayback = React.useCallback(() => {
    for (const source of activeOutputSourcesRef.current) {
      try {
        source.stop();
      } catch {
        // Already ended
      }
    }
    activeOutputSourcesRef.current.clear();
    if (livePlaybackCtxRef.current) {
      nextPlaybackTimeRef.current = livePlaybackCtxRef.current.currentTime;
    } else {
      nextPlaybackTimeRef.current = 0;
    }
  }, []);

  /** Ends the call and returns the words that were still being said when it ended. */
  const disconnectLiveVoice = React.useCallback((): CoachMessage[] => {
    liveEpochRef.current += 1;
    if (liveIdleTimerRef.current) {
      clearInterval(liveIdleTimerRef.current);
      liveIdleTimerRef.current = null;
    }
    if (liveRafRef.current !== null) {
      cancelAnimationFrame(liveRafRef.current);
      liveRafRef.current = null;
    }
    if (liveProcessorRef.current) {
      liveProcessorRef.current.onaudioprocess = null;
      liveProcessorRef.current.disconnect();
      liveProcessorRef.current = null;
    }
    if (liveMicStreamRef.current) {
      for (const track of liveMicStreamRef.current.getTracks()) {
        track.stop();
      }
      liveMicStreamRef.current = null;
    }
    if (liveCaptureCtxRef.current) {
      void liveCaptureCtxRef.current.close().catch(() => undefined);
      liveCaptureCtxRef.current = null;
    }
    stopLiveAudioPlayback();
    if (livePlaybackCtxRef.current) {
      void livePlaybackCtxRef.current.close().catch(() => undefined);
      livePlaybackCtxRef.current = null;
    }
    if (liveSessionRef.current) {
      try {
        liveSessionRef.current.close();
      } catch {
        // Ignore close errors
      }
      liveSessionRef.current = null;
    }

    // Commit any lingering live transcription drafts cleanly
    const pendingUser = liveUser.text;
    const pendingCoach = liveCoach.text;
    const cutOff: CoachMessage[] = [];
    if (pendingUser) {
      cutOff.push({
        id: crypto.randomUUID(),
        role: "user",
        textEn: pendingUser,
        via: "live",
        createdAt: new Date().toISOString(),
      });
    }
    if (pendingCoach) {
      cutOff.push({
        id: crypto.randomUUID(),
        role: "coach",
        textEn: pendingCoach,
        createdAt: new Date().toISOString(),
      });
    }
    if (cutOff.length > 0) setMessages((prev) => [...prev, ...cutOff]);
    liveUser.clear();
    liveCoach.clear();
    setLiveUserDraft("");
    setLiveCoachDraft("");
    setWaveformLevels(IDLE_WAVE_HEIGHTS);
    setLiveState("idle");
    return cutOff;
  }, [liveCoach, liveUser, stopLiveAudioPlayback]);

  React.useEffect(() => {
    return () => {
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      }
      cleanupPttResources();
      disconnectLiveVoice();
    };
  }, [cleanupPttResources, disconnectLiveVoice]);

  React.useEffect(() => {
    // Only the greeting so far: leave the page at the top, where today's words are.
    if (messages.length <= 1 && !liveUserDraft && !liveCoachDraft) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length, liveUserDraft, liveCoachDraft]);

  const startConversation = (nextPartner: SpeakingPartner) => {
    cleanupPttResources();
    if (liveState !== "idle") disconnectLiveVoice();
    setPartner(nextPartner);
    setReport(null);
    setSavedConversationId(undefined);
    setLiveNoticeAr(null);
    setMicWarning(null);
    setUnsentRecording(null);
    setDraftText("");
    sessionStartRef.current = null;
    setMessages([greetingFrom(nextPartner)]);
    setSettingsOpen(false);
  };

  const handlePartnerChange = (nextPartner: SpeakingPartner) => {
    if (nextPartner.id === partner.id) {
      setSettingsOpen(false);
      return;
    }
    setAccent(nextPartner.accent);
    startConversation(nextPartner);
  };

  const submitSpeakingTurn = React.useCallback(
    async (payload: TurnPayload): Promise<boolean> => {
      setSubmittingTurn(true);
      setMicWarning(null);
      try {
        const response = await fetch("/api/speaking/turn", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            personaId: partner.id,
            accent,
            conversationId: conversationIdOf(messages),
            history: messages.slice(-MAX_HISTORY_TURNS).map((m) => ({
              role: m.role,
              textEn: m.textEn,
              createdAt: m.createdAt,
            })),
            answersBefore: messages.filter((m) => m.role === "user").length,
            userText: payload.userText,
            audioBase64: payload.audioBase64,
            mimeType: payload.mimeType,
          }),
        });

        const data = (await response.json().catch(() => null)) as {
          userTranscript?: string;
          coachReplyEn?: string;
          coachTipAr?: string;
          error?: string;
        } | null;

        if (
          !response.ok ||
          !data?.userTranscript ||
          !data?.coachReplyEn
        ) {
          toast.error(data?.error || "Could not process speaking turn.");
          return false;
        }

        const nowIso = new Date().toISOString();
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "user",
            textEn: data.userTranscript!,
            via: payload.audioBase64 ? "recording" : "typing",
            createdAt: nowIso,
          },
          {
            id: crypto.randomUUID(),
            role: "coach",
            textEn: data.coachReplyEn!,
            tipAr: data.coachTipAr,
            createdAt: nowIso,
          },
        ]);
        return true;
      } catch {
        toast.error("No connection. Try again.");
        return false;
      } finally {
        setSubmittingTurn(false);
      }
    },
    [accent, messages, partner.id],
  );

  const handleSendTextTurn = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = draftText.trim();
    if (!clean || submittingTurn) return;
    sessionStartRef.current ??= Date.now();
    setDraftText("");
    // Not sent: give the learner their words back, unless they wrote something new meanwhile.
    if (!(await submitSpeakingTurn({ userText: clean }))) setDraftText((current) => current || clean);
  };

  const sendRecording = async (recording: TurnPayload) => {
    setUnsentRecording(null);
    if (!(await submitSpeakingTurn(recording))) setUnsentRecording(recording);
  };

  const startPttRecording = async () => {
    if (isRecording || submittingTurn) return;
    setMicWarning(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicWarning(
        "This browser can't record. Type your answer instead.",
      );
      setTyping(true);
      return;
    }

    const epoch = ++pttEpochRef.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (pttEpochRef.current !== epoch) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return;
      }
      pttStreamRef.current = stream;

      const mimeType = pickSupportedRecorderMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      pttChunksRef.current = [];
      speechDraftRef.current = "";
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          pttChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const capturedText = speechDraftRef.current.trim();
        const blobMime = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(pttChunksRef.current, { type: blobMime });
        cleanupPttResources();
        setIsRecording(false);

        if (blob.size === 0 && !capturedText) {
          return;
        }

        void (async () => {
          try {
            const base64 = blob.size > 0 ? await blobToBase64(blob) : undefined;
            await sendRecording({
              userText: capturedText || undefined,
              audioBase64: base64,
              mimeType: blobMime,
            });
          } catch {
            toast.error("Failed to process voice recording.");
          }
        })();
      };

      // Optional browser SpeechRecognition alongside MediaRecorder for instant transcripts
      const speechWindow = window as unknown as {
        SpeechRecognition?: SpeechRecognitionCtor;
        webkitSpeechRecognition?: SpeechRecognitionCtor;
      };
      const RecognitionCtor =
        speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;

      if (RecognitionCtor) {
        try {
          const recognition = new RecognitionCtor();
          recognition.continuous = true;
          recognition.interimResults = true;
          recognition.lang = accent === "UK" ? "en-GB" : "en-US";
          recognition.onresult = (ev) => {
            if (!ev.results) return;
            const parts: string[] = [];
            for (let i = 0; i < ev.results.length; i += 1) {
              const transcript = ev.results[i]?.[0]?.transcript;
              if (transcript) parts.push(transcript);
            }
            speechDraftRef.current = parts.join(" ").trim();
          };
          recognition.onerror = () => {
            // Audio blob fallback still handles turn seamlessly
          };
          recognition.start();
          speechRecRef.current = recognition;
        } catch {
          // Ignore SpeechRecognition startup error
        }
      }

      // Live audio waveform analyser
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        pttAudioCtxRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        const freqData = new Uint8Array(analyser.frequencyBinCount);

        const updateWave = () => {
          analyser.getByteFrequencyData(freqData);
          const next = Array.from({ length: WAVEFORM_BARS }, (_, idx) => {
            const bin = freqData[idx % freqData.length] ?? 0;
            return Math.min(1, Math.max(0.14, bin / 220));
          });
          setWaveformLevels(next);
          pttRafRef.current = requestAnimationFrame(updateWave);
        };
        pttRafRef.current = requestAnimationFrame(updateWave);
      }

      recorder.start(250);
      sessionStartRef.current ??= Date.now();
      setIsRecording(true);
      setRecordingSec(0);
      pttTimerRef.current = setInterval(() => {
        setRecordingSec((prev) => prev + 1);
      }, 1000);
    } catch {
      if (pttEpochRef.current !== epoch) return;
      cleanupPttResources();
      setIsRecording(false);
      setMicWarning(
        "The microphone is blocked. Allow it in the browser, or type your answer.",
      );
      setTyping(true);
    }
  };

  const stopPttRecording = (cancel = false) => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") {
      cleanupPttResources();
      setIsRecording(false);
      return;
    }
    if (cancel) {
      recorder.onstop = null;
      recorder.stop();
      cleanupPttResources();
      setIsRecording(false);
      return;
    }
    recorder.stop();
  };

  const schedulePcmAudioPlayback = React.useCallback(
    (base64Pcm: string) => {
      const ctx = livePlaybackCtxRef.current;
      if (!ctx) return;

      try {
        const samples = base64PcmToFloat32(base64Pcm);
        if (samples.length === 0) return;

        const audioBuffer = ctx.createBuffer(1, samples.length, 24000);
        audioBuffer.getChannelData(0).set(samples);

        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(ctx.destination);

        const now = ctx.currentTime;
        const startAt = Math.max(now + 0.02, nextPlaybackTimeRef.current);
        nextPlaybackTimeRef.current = startAt + audioBuffer.duration;

        activeOutputSourcesRef.current.add(source);
        source.onended = () => {
          activeOutputSourcesRef.current.delete(source);
          liveLastActivityRef.current = Date.now();
        };
        source.start(startAt);
      } catch {
        // Ignore malformed audio frame
      }
    },
    [],
  );

  const startLiveVoiceSession = async () => {
    if (liveState === "connecting" || liveState === "connected") return;
    cleanupPttResources();
    const epoch = ++liveEpochRef.current;
    setLiveState("connecting");
    setLiveNoticeAr(null);
    setMicWarning(null);

    try {
      const tokenRes = await fetch("/api/live/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personaId: partner.id, accent, conversationId: conversationIdOf(messages) }),
      });

      if (liveEpochRef.current !== epoch) return;

      const tokenBody = (await tokenRes.json().catch(() => null)) as
        | {
            mode: "live" | "demo_ptt";
            available: boolean;
            token?: string;
            model?: string;
            reasonAr?: string;
          }
        | null;

      if (liveEpochRef.current !== epoch) return;

      if (!tokenRes.ok || !tokenBody?.available || !tokenBody.token) {
        const reason =
          tokenBody?.reasonAr ||
          "وضع الصوت المباشر غير متاح حالياً — تقدر تتكلم بوضع اضغط واتكلم (Push-to-Talk).";
        setLiveNoticeAr(reason);
        setLiveState("idle");
        return;
      }

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setLiveNoticeAr(
          "المتصفح الحالي مش داعم فتح المايك للبث المباشر — استخدم وضع اضغط واتكلم أو الكتابة.",
        );
        setLiveState("idle");
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      if (liveEpochRef.current !== epoch) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return;
      }
      liveMicStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;

      const captureCtx = new AudioCtx();
      const playbackCtx = new AudioCtx({ sampleRate: 24000 });
      liveCaptureCtxRef.current = captureCtx;
      livePlaybackCtxRef.current = playbackCtx;
      nextPlaybackTimeRef.current = playbackCtx.currentTime;

      // The Gemini SDK is large and only needed once a live session starts, so it is
      // fetched here instead of with the page.
      const { GoogleGenAI, Modality } = await import("@google/genai");
      if (liveEpochRef.current !== epoch) return;
      const ai = new GoogleGenAI({
        apiKey: tokenBody.token,
        httpOptions: { apiVersion: "v1alpha" },
      });

      const liveModel = tokenBody.model || "gemini-4-live";

      const session = await ai.live.connect({
        model: liveModel,
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
        callbacks: {
          onopen: () => {
            if (liveEpochRef.current !== epoch) return;
            setLiveState("connected");
            toast.success("Connected. Start talking!");
          },
          onmessage: (message: LiveServerMessage) => {
            if (liveEpochRef.current !== epoch) return;
            const serverContent = message.serverContent;
            if (!serverContent) return;

            if (serverContent.interrupted) {
              stopLiveAudioPlayback();
            }

            if (hearLearner(liveUser, serverContent)) {
              liveLastActivityRef.current = Date.now();
              setLiveUserDraft(liveUser.text);
            }

            if (serverContent.outputTranscription?.text) {
              liveCoach.addFinished(serverContent.outputTranscription.text);
              setLiveCoachDraft(liveCoach.text);
            }

            const parts = serverContent.modelTurn?.parts ?? [];
            for (const part of parts) {
              if (
                part.inlineData?.data &&
                part.inlineData.mimeType?.includes("audio/pcm")
              ) {
                schedulePcmAudioPlayback(part.inlineData.data);
              }
            }

            if (serverContent.turnComplete) {
              const userLine = liveUser.text;
              const coachLine = liveCoach.text;
              if (userLine || coachLine) {
                const nowIso = new Date().toISOString();
                setMessages((prev) => {
                  const next = [...prev];
                  if (userLine) {
                    next.push({
                      id: crypto.randomUUID(),
                      role: "user",
                      textEn: userLine,
                      via: "live",
                      createdAt: nowIso,
                    });
                  }
                  if (coachLine) {
                    next.push({
                      id: crypto.randomUUID(),
                      role: "coach",
                      textEn: coachLine,
                      createdAt: nowIso,
                    });
                  }
                  return next;
                });
              }
              liveUser.clear();
              liveCoach.clear();
              setLiveUserDraft("");
              setLiveCoachDraft("");
            }
          },
          onerror: () => {
            // A cancelled or replaced attempt must not tear down the current one.
            if (liveEpochRef.current !== epoch) return;
            setLiveNoticeAr(
              "اتصال Gemini Live اتقطع — تقدر تكمل فوراً بوضع اضغط واتكلم.",
            );
            disconnectLiveVoice();
          },
          onclose: () => {
            if (liveEpochRef.current !== epoch) return;
            disconnectLiveVoice();
          },
        },
      });

      if (liveEpochRef.current !== epoch) {
        try {
          session.close();
        } catch {
          // Ignore close errors
        }
        return;
      }

      liveSessionRef.current = session;
      sessionStartRef.current ??= Date.now();

      liveLastActivityRef.current = Date.now();
      liveIdleTimerRef.current = setInterval(() => {
        const now = Date.now();
        const coachSpeaking = activeOutputSourcesRef.current.size > 0;
        if (coachSpeaking) liveLastActivityRef.current = now;
        if (!isLiveIdle({ lastActivityAt: liveLastActivityRef.current, coachSpeaking, now })) return;
        disconnectLiveVoice();
        setLiveNoticeAr(
          "قفلنا الـ Live عشان بقاله دقيقة من غير كلام، وكده بنوفّر من استهلاك الـ AI. لما تكون جاهز افتحه تاني.",
        );
      }, 5_000);

      const micSource = captureCtx.createMediaStreamSource(stream);
      const analyser = captureCtx.createAnalyser();
      analyser.fftSize = 64;
      const processor = captureCtx.createScriptProcessor(4096, 1, 1);
      liveProcessorRef.current = processor;

      processor.onaudioprocess = (ev) => {
        if (!liveSessionRef.current) return;
        const floatData = ev.inputBuffer.getChannelData(0);
        const pcm16 = downsampleToInt16Pcm(
          floatData,
          captureCtx.sampleRate,
          16000,
        );
        const base64Pcm = int16ToBase64(pcm16);
        try {
          liveSessionRef.current.sendRealtimeInput({
            audio: {
              data: base64Pcm,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        } catch {
          // Session closed mid-chunk
        }
      };

      micSource.connect(analyser);
      analyser.connect(processor);
      processor.connect(captureCtx.destination);

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const tickWave = () => {
        analyser.getByteFrequencyData(freqData);
        setWaveformLevels(
          Array.from({ length: WAVEFORM_BARS }, (_, idx) => {
            const bin = freqData[idx % freqData.length] ?? 0;
            return Math.min(1, Math.max(0.15, bin / 210));
          }),
        );
        liveRafRef.current = requestAnimationFrame(tickWave);
      };
      liveRafRef.current = requestAnimationFrame(tickWave);
    } catch {
      if (liveEpochRef.current !== epoch) return;
      disconnectLiveVoice();
      setLiveNoticeAr(
        "تعذر تشغيل البث المباشر دلوقتي — حولناك تلقائياً لوضع اضغط واتكلم (Push-to-Talk).",
      );
      setLiveState("idle");
    }
  };

  const handleFinalizeSession = async () => {
    if (finalizingSession || userTurnsCount === 0) return;

    // A microphone that is still waiting for permission must not open behind the report.
    cleanupPttResources();
    const turns = [...messages, ...(liveState === "idle" ? [] : disconnectLiveVoice())];
    const said = turns.filter((turn) => turn.role === "user");
    const conversationId = conversationIdOf(turns);
    const spokenMode = said.some((turn) => turn.via === "live")
      ? "live"
      : said.some((turn) => turn.via === "recording")
        ? "push_to_talk"
        : "text";

    setFinalizingSession(true);
    try {
      const startedAt = sessionStartRef.current ?? Date.now();
      const durationSec = Math.min(
        MAX_CONVERSATION_SEC,
        Math.max(15, Math.round((Date.now() - startedAt) / 1000)),
      );
      const response = await fetch("/api/speaking/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personaId: partner.id,
          mode: partner.id === "ielts_examiner" && spokenMode !== "text" ? "ielts_mock" : spokenMode,
          accent,
          topic: partner.topic,
          durationSec,
          conversationId,
          turns: turns.map((m) => ({
            role: m.role,
            textEn: m.textEn,
            createdAt: m.createdAt,
            typed: m.via === "typing",
          })),
        }),
      });

      const body = (await response.json().catch(() => null)) as {
        session?: SpeakingSessionDto;
        corrections?: SpeakingCorrectionDto[];
        detectedWeakSounds?: WeakSoundRecordDto[];
        error?: string;
      } | null;

      if (!response.ok || !body?.session) {
        toast.error(body?.error || "Could not save this conversation. Try again.");
        return;
      }

      setSavedConversationId(conversationId);
      setReport({
        session: body.session,
        corrections: body.corrections ?? [],
        detectedWeakSounds: body.detectedWeakSounds ?? [],
      });
      window.scrollTo({ top: 0 });
      window.dispatchEvent(new CustomEvent("fluency:speaking-updated"));
    } catch {
      toast.error("No connection. Your conversation is still here, so try again.");
    } finally {
      setFinalizingSession(false);
    }
  };

  const started = userTurnsCount > 0;
  const inCall = liveState === "connected";
  // Talking, or waiting for an answer: nothing here may change the conversation meanwhile.
  const occupied = isRecording || submittingTurn || finalizingSession || liveState !== "idle";
  const busy = !report && (started || occupied || unsentRecording !== null);

  React.useEffect(() => {
    onBusyChange(busy);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);

  if (report) {
    return (
      <SessionReport
        report={report}
        accent={accent}
        onKeepTalking={() => setReport(null)}
        onNewConversation={() => {
          startConversation(partner);
          // The report is long; the new conversation starts with what to say.
          window.scrollTo({ top: 0 });
        }}
        onPracticeSounds={onPracticeSounds}
      />
    );
  }

  const PartnerIcon = partner.icon;

  return (
    <section aria-label="Conversation" className="space-y-4">
      <PracticePlanCard conversationId={savedConversationId} />

      <button
        type="button"
        disabled={occupied}
        aria-haspopup="dialog"
        onClick={() => setSettingsOpen(true)}
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-border bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted disabled:cursor-default disabled:opacity-60"
      >
        <PartnerIcon className="size-4 text-primary" aria-hidden="true" />
        <span>
          <span className="font-normal text-ink-muted">Talking to:</span> {partner.label}
        </span>
        <ChevronDown className="size-4 text-ink-muted" aria-hidden="true" />
      </button>

      <ol aria-label="Messages" className="space-y-3">
        {messages.map((message) => (
          <MessageBubble key={message.id} message={message} accent={accent} showText={showText} />
        ))}
        {liveUserDraft && showText ? <DraftBubble role="user" text={liveUserDraft} /> : null}
        {liveCoachDraft && showText ? <DraftBubble role="coach" text={liveCoachDraft} /> : null}
        {submittingTurn ? (
          <li className="flex items-center gap-2 text-sm text-ink-muted">
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            The coach is answering…
          </li>
        ) : null}
      </ol>
      {/* The margin keeps the last message above the buttons that stick to the bottom. */}
      <div ref={messagesEndRef} className="scroll-mb-72 md:scroll-mb-56" />

      {/* Always on screen, however long the conversation gets */}
      <div
        className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-30 space-y-3 rounded-2xl border border-border bg-surface/95 p-3 shadow-lg backdrop-blur-md md:bottom-4"
      >
        {liveNoticeAr ? (
          <ArText as="p" role="status" className="rounded-xl bg-accent-soft px-3 py-2 text-sm text-ink">
            {liveNoticeAr}
          </ArText>
        ) : null}
        {micWarning ? (
          <p role="status" className="rounded-xl bg-accent-soft px-3 py-2 text-sm text-accent-ink">
            {micWarning}
          </p>
        ) : null}

        {isRecording || inCall ? (
          <Waveform levels={waveformLevels} still={prefersReducedMotion} />
        ) : null}

        {isRecording ? (
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <Button variant="outline" size="lg" onClick={() => stopPttRecording(true)}>
              <X className="size-4" aria-hidden="true" />
              Cancel
            </Button>
            <Button size="lg" onClick={() => stopPttRecording(false)}>
              <Square className="size-4" aria-hidden="true" />
              Send ({formatTimer(recordingSec)})
            </Button>
          </div>
        ) : liveState !== "idle" ? (
          <Button variant="danger" size="lg" className="w-full" onClick={disconnectLiveVoice}>
            {inCall ? (
              <PhoneOff className="size-4" aria-hidden="true" />
            ) : (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            )}
            {inCall ? "End call" : "Connecting… Cancel"}
          </Button>
        ) : unsentRecording ? (
          <div className="space-y-2">
            <p role="status" className="text-center text-sm text-ink">
              Your recording wasn&apos;t sent. It&apos;s still here.
            </p>
            <div className="grid grid-cols-[auto_1fr] gap-2">
              <Button variant="outline" size="lg" onClick={() => setUnsentRecording(null)}>
                Delete it
              </Button>
              <Button size="lg" onClick={() => void sendRecording(unsentRecording)}>
                <Send className="size-4" aria-hidden="true" />
                Send again
              </Button>
            </div>
          </div>
        ) : typing ? (
          <form onSubmit={handleSendTextTurn} className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Use the microphone"
              disabled={occupied}
              onClick={() => setTyping(false)}
            >
              <Mic className="size-5" aria-hidden="true" />
            </Button>
            <Input
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder="Type your answer"
              aria-label="Your answer in English"
              disabled={occupied}
              dir="ltr"
              className="min-w-0 flex-1"
            />
            <Button type="submit" size="icon" aria-label="Send" disabled={!draftText.trim() || occupied}>
              <Send className="size-5" aria-hidden="true" />
            </Button>
          </form>
        ) : (
          <div className="grid grid-cols-3 items-end justify-items-center">
            <SideAction icon={Keyboard} label="Type" disabled={occupied} onClick={() => setTyping(true)} />
            <button
              type="button"
              disabled={occupied}
              onClick={startPttRecording}
              className="group flex cursor-pointer flex-col items-center gap-1.5 text-sm font-semibold text-ink disabled:cursor-default disabled:opacity-50"
            >
              <span className="flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md transition-colors group-hover:bg-primary-hover">
                <Mic className="size-7" aria-hidden="true" />
              </span>
              Tap to speak
            </button>
            <SideAction icon={Phone} label="Live call" disabled={occupied} onClick={startLiveVoiceSession} />
          </div>
        )}

        {started && !isRecording ? (
          <Button
            variant="soft"
            className="w-full"
            disabled={submittingTurn || finalizingSession || unsentRecording !== null}
            onClick={handleFinalizeSession}
          >
            {finalizingSession ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Sparkles className="size-4" aria-hidden="true" />
            )}
            {finalizingSession ? "Checking your English…" : "Finish and see my corrections"}
          </Button>
        ) : null}
      </div>

      {busy ? null : <PastCorrections />}

      <CoachSettingsSheet
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        partner={partner}
        onPartnerChange={handlePartnerChange}
        accent={accent}
        onAccentChange={setAccent}
        showText={showText}
        onShowTextChange={setShowText}
        started={started || unsentRecording !== null}
        onStartOver={() => startConversation(partner)}
      />
    </section>
  );
}

function SideAction({
  icon: Icon,
  label,
  disabled,
  onClick,
}: {
  icon: typeof Mic;
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="group flex cursor-pointer flex-col items-center gap-1.5 text-xs font-medium text-ink-muted disabled:cursor-default disabled:opacity-50"
    >
      <span className="flex size-12 items-center justify-center rounded-full border border-border bg-surface text-ink transition-colors group-hover:bg-surface-muted">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      {label}
    </button>
  );
}

function Waveform({ levels, still }: { levels: number[]; still: boolean }) {
  return (
    <div className="flex h-10 items-center justify-center gap-1.5" aria-hidden="true">
      {levels.map((level, idx) => (
        <motion.span
          key={idx}
          className="w-1.5 rounded-full bg-primary"
          animate={{ height: `${Math.round(Math.max(18, level * 100))}%` }}
          transition={still ? { duration: 0 } : { duration: 0.12, ease: "easeOut" }}
        />
      ))}
    </div>
  );
}

function DraftBubble({ role, text }: { role: CoachMessage["role"]; text: string }) {
  return (
    <li className={cn("flex", role === "user" ? "justify-end" : "justify-start")}>
      <EnText
        as="p"
        className="max-w-[88%] rounded-2xl border border-dashed border-border px-4 py-3 text-base text-ink-muted"
      >
        {text}
      </EnText>
    </li>
  );
}

function MessageBubble({
  message,
  accent,
  showText,
}: {
  message: CoachMessage;
  accent: AccentPreference;
  showText: boolean;
}) {
  const isUser = message.role === "user";
  return (
    <li className={cn("flex flex-col gap-2", isUser ? "items-end" : "items-start")}>
      {/* The tip is about what the learner just said, so it comes before the coach's answer. */}
      {message.tipAr ? (
        <ArText as="p" className="self-stretch rounded-xl bg-accent-soft px-3 py-2 text-sm text-ink">
          {message.tipAr}
        </ArText>
      ) : null}
      <div
        className={cn(
          "flex max-w-[88%] items-start gap-2 rounded-2xl px-4 py-3 text-ink",
          isUser ? "bg-primary-soft" : "border border-border bg-surface",
        )}
      >
        <span className="visually-hidden">{isUser ? "You:" : "Coach:"}</span>
        {showText ? (
          <InteractiveText
            text={message.textEn}
            sourceType="speaking"
            className="min-w-0 text-base leading-relaxed [&_p]:m-0"
          />
        ) : (
          <span className="flex min-h-9 items-center gap-2 text-sm text-ink-muted">
            <Volume2 className="size-4" aria-hidden="true" />
            Text hidden
          </span>
        )}
        {isUser ? null : (
          <AudioButton
            text={message.textEn}
            accent={accent}
            size="sm"
            label=""
            ariaLabel="Listen to the coach"
            className="shrink-0"
          />
        )}
      </div>
    </li>
  );
}
