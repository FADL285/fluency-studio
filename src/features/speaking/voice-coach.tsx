"use client";

import * as React from "react";
import type { LiveServerMessage, Session } from "@google/genai";
import { motion, useReducedMotion } from "motion/react";
import {
  BookOpenCheck,
  Briefcase,
  Coffee,
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Volume2,
  Waves,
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
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ErrorLog } from "@/features/speaking/error-log";
import type { SpeakingSessionDto } from "@/lib/speaking/types";
import type {
  SpeakingCorrectionDto,
  SpeakingPersona,
  SpeakingPersonaId,
  SpeakingTurnMessage,
  WeakSoundRecordDto,
} from "@/lib/speaking/types";
import type { AccentPreference } from "@/lib/types/domain";
import { cn } from "@/lib/utils";
import { isLiveIdle } from "@/features/speaking/live-idle";

type CoachMode = "live" | "push_to_talk";
type LiveConnectionState = "idle" | "connecting" | "connected" | "fallback";

interface CoachMessage extends SpeakingTurnMessage {
  id: string;
  tipAr?: string;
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

const FALLBACK_PERSONAS: SpeakingPersona[] = [
  {
    id: "casual_friend",
    name: "Casual Native Friend",
    subtitleAr: "صاحبك النيتيف — كلام يومي، تعبيرات طبيعية، وidioms خفيفة",
    defaultAccent: "US",
    cefrFocus: "B2–C1 Natural Flow",
    systemPromptHint: "",
    starterPromptEn:
      "Hey! Good to catch up — how has your week been going so far? Anything fun or chaotic happening lately?",
  },
  {
    id: "swe_interviewer",
    name: "Senior Software Engineer Interviewer",
    subtitleAr: "انترفيو سينيور — System Design، PR reviews، و Tradeoffs",
    defaultAccent: "US",
    cefrFocus: "B2–C1 Tech & Leadership",
    systemPromptHint: "",
    starterPromptEn:
      "Thanks for joining today! To kick things off, tell me about a tricky bottleneck or architecture tradeoff you navigated recently.",
  },
  {
    id: "everyday_life",
    name: "Everyday Life",
    subtitleAr: "مواقف الحياة اليومية — سفر، مطاعم، ومناقشات سريعة",
    defaultAccent: "UK",
    cefrFocus: "B1–B2 Practical Situations",
    systemPromptHint: "",
    starterPromptEn:
      "Hi there! Imagine we just met at a busy coworking cafe in London — what brings you to this neighborhood today?",
  },
  {
    id: "ielts_examiner",
    name: "IELTS Speaking Examiner",
    subtitleAr: "ممتحن IELTS — أسئلة Part 1 و 2 و 3 وتجهيز لباند 8+",
    defaultAccent: "UK",
    cefrFocus: "Band 7.5–8.5+ Exam",
    systemPromptHint: "",
    starterPromptEn:
      "Good morning. Let's start with Part 1 of the speaking test. Can you tell me about the area where you live and what you like most about it?",
  },
];

const PERSONA_QUICK_STARTERS: Record<SpeakingPersonaId, string[]> = {
  casual_friend: [
    "My week was swamped with work, so I want to play it by ear this weekend.",
    "Yesterday I go to a new cafe and I very like their iced coffee.",
  ],
  swe_interviewer: [
    "We noticed a database query bottleneck, so we added a Redis caching layer.",
    "I am agree with keeping the service stateless, and we discuss about latency tradeoffs.",
  ],
  everyday_life: [
    "I just moved nearby and I am looking for a quiet cafe with solid Wi-Fi.",
    "Can you recommend me a good neighborhood spot around here?",
  ],
  ielts_examiner: [
    "My neighborhood is lively and walkable, though rush-hour traffic can be tough.",
    "I think public transport makes a huge difference for commuters.",
  ],
};

const WAVEFORM_BARS = 20;
const IDLE_WAVE_HEIGHTS = Array.from({ length: WAVEFORM_BARS }, (_, i) => {
  const arc = Math.sin((i / (WAVEFORM_BARS - 1)) * Math.PI);
  return 0.18 + arc * 0.22;
});

function getPersonaIcon(id: SpeakingPersonaId) {
  switch (id) {
    case "swe_interviewer":
      return Briefcase;
    case "ielts_examiner":
      return GraduationCap;
    case "everyday_life":
      return Coffee;
    default:
      return Sparkles;
  }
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

export interface VoiceCoachProps {
  personas?: SpeakingPersona[];
  showErrorLog?: boolean;
  onSessionFinalized?: (payload: FinalizedSessionPayload) => void;
  onAccentChange?: (accent: AccentPreference) => void;
}

export function VoiceCoach({
  personas = FALLBACK_PERSONAS,
  showErrorLog = false,
  onSessionFinalized,
  onAccentChange,
}: VoiceCoachProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());

  const [selectedPersonaId, setSelectedPersonaId] =
    React.useState<SpeakingPersonaId>("casual_friend");
  const activePersona = React.useMemo(
    () => personas.find((p) => p.id === selectedPersonaId) ?? personas[0],
    [personas, selectedPersonaId],
  );

  const [accent, setAccent] = React.useState<AccentPreference>(
    activePersona.defaultAccent,
  );
  const [coachMode, setCoachMode] = React.useState<CoachMode>("push_to_talk");
  const [showTranscript, setShowTranscript] = React.useState(true);

  const [messages, setMessages] = React.useState<CoachMessage[]>(() => [
    {
      id: "starter-coach-turn",
      role: "coach",
      textEn: activePersona.starterPromptEn,
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ]);

  const [draftText, setDraftText] = React.useState("");
  const [submittingTurn, setSubmittingTurn] = React.useState(false);

  // Push-to-Talk MediaRecorder state
  const [isRecording, setIsRecording] = React.useState(false);
  const [recordingSec, setRecordingSec] = React.useState(0);
  const [waveformLevels, setWaveformLevels] =
    React.useState<number[]>(IDLE_WAVE_HEIGHTS);
  const [micWarning, setMicWarning] = React.useState<string | null>(null);

  // Live Gemini WebSocket state
  const [liveState, setLiveState] =
    React.useState<LiveConnectionState>("idle");
  const [liveFallbackReasonAr, setLiveFallbackReasonAr] = React.useState<
    string | null
  >(null);
  const [liveUserDraft, setLiveUserDraft] = React.useState("");
  const [liveCoachDraft, setLiveCoachDraft] = React.useState("");

  // Session finalize & report state
  const sessionStartRef = React.useRef<number>(0);
  const [finalizingSession, setFinalizingSession] = React.useState(false);
  const [finalizedSession, setFinalizedSession] =
    React.useState<SpeakingSessionDto | null>(null);
  const [finalizedCorrections, setFinalizedCorrections] = React.useState<
    SpeakingCorrectionDto[] | null
  >(null);
  const [finalizedWeakSounds, setFinalizedWeakSounds] = React.useState<
    WeakSoundRecordDto[] | null
  >(null);
  const [reportRefreshCount, setReportRefreshCount] = React.useState(0);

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
  const liveUserDraftRef = React.useRef<string>("");
  const liveCoachDraftRef = React.useRef<string>("");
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

  const disconnectLiveVoice = React.useCallback(() => {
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
    const pendingUser = liveUserDraftRef.current.trim();
    const pendingCoach = liveCoachDraftRef.current.trim();
    if (pendingUser || pendingCoach) {
      setMessages((prev) => {
        const next = [...prev];
        if (pendingUser) {
          next.push({
            id: crypto.randomUUID(),
            role: "user",
            textEn: pendingUser,
            createdAt: new Date().toISOString(),
          });
        }
        if (pendingCoach) {
          next.push({
            id: crypto.randomUUID(),
            role: "coach",
            textEn: pendingCoach,
            createdAt: new Date().toISOString(),
          });
        }
        return next;
      });
    }
    liveUserDraftRef.current = "";
    liveCoachDraftRef.current = "";
    setLiveUserDraft("");
    setLiveCoachDraft("");
    setWaveformLevels(IDLE_WAVE_HEIGHTS);
    setLiveState("idle");
  }, [stopLiveAudioPlayback]);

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
    sessionStartRef.current = Date.now();
  }, []);

  React.useEffect(() => {
    // Only the greeting so far: leave the page at the top, where today's words are.
    if (messages.length <= 1 && !liveUserDraft && !liveCoachDraft) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length, liveUserDraft, liveCoachDraft]);

  const handleSelectPersona = React.useCallback(
    (persona: SpeakingPersona) => {
      if (isRecording) return;
      if (liveState === "connected" || liveState === "connecting") {
        disconnectLiveVoice();
      }
      const nowIso = new Date().toISOString();
      setSelectedPersonaId(persona.id);
      setAccent(persona.defaultAccent);
      onAccentChange?.(persona.defaultAccent);
      setFinalizedSession(null);
      setFinalizedCorrections(null);
      setFinalizedWeakSounds(null);
      sessionStartRef.current = Date.now();
      setMessages([
        {
          id: crypto.randomUUID(),
          role: "coach",
          textEn: persona.starterPromptEn,
          createdAt: nowIso,
        },
      ]);
    },
    [disconnectLiveVoice, isRecording, liveState, onAccentChange],
  );

  const handleResetConversation = React.useCallback(() => {
    if (isRecording) return;
    if (liveState === "connected" || liveState === "connecting") {
      disconnectLiveVoice();
    }
    const nowIso = new Date().toISOString();
    setFinalizedSession(null);
    setFinalizedCorrections(null);
    setFinalizedWeakSounds(null);
    sessionStartRef.current = Date.now();
    setMessages([
      {
        id: crypto.randomUUID(),
        role: "coach",
        textEn: activePersona.starterPromptEn,
        createdAt: nowIso,
      },
    ]);
  }, [activePersona.starterPromptEn, disconnectLiveVoice, isRecording, liveState]);

  const submitSpeakingTurn = React.useCallback(
    async (payload: {
      userText?: string;
      audioBase64?: string;
      mimeType?: string;
    }) => {
      setSubmittingTurn(true);
      setMicWarning(null);
      try {
        const response = await fetch("/api/speaking/turn", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            personaId: selectedPersonaId,
            accent,
            history: messages.map((m) => ({
              role: m.role,
              textEn: m.textEn,
              createdAt: m.createdAt,
            })),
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
          return;
        }

        const nowIso = new Date().toISOString();
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "user",
            textEn: data.userTranscript!,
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
      } catch {
        toast.error("Network error while sending speaking turn.");
      } finally {
        setSubmittingTurn(false);
      }
    },
    [accent, messages, selectedPersonaId],
  );

  const handleSendTextTurn = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = draftText.trim();
    if (!clean || submittingTurn) return;
    setDraftText("");
    await submitSpeakingTurn({ userText: clean });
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
        "Microphone recording is unavailable in this browser. Type your message below instead!",
      );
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
            await submitSpeakingTurn({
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
      setIsRecording(true);
      setRecordingSec(0);
      pttTimerRef.current = setInterval(() => {
        setRecordingSec((prev) => prev + 1);
      }, 1000);
    } catch {
      cleanupPttResources();
      setIsRecording(false);
      setMicWarning(
        "Microphone access was denied or unavailable. Type your response below anytime.",
      );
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
    const epoch = ++liveEpochRef.current;
    setCoachMode("live");
    setLiveState("connecting");
    setLiveFallbackReasonAr(null);
    setMicWarning(null);

    try {
      const tokenRes = await fetch("/api/live/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personaId: selectedPersonaId, accent }),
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
        setLiveFallbackReasonAr(reason);
        setLiveState("fallback");
        setCoachMode("push_to_talk");
        return;
      }

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setLiveFallbackReasonAr(
          "المتصفح الحالي مش داعم فتح المايك للبث المباشر — استخدم وضع اضغط واتكلم أو الكتابة.",
        );
        setLiveState("fallback");
        setCoachMode("push_to_talk");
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
            toast.success("Live Voice connected — speak naturally!");
          },
          onmessage: (message: LiveServerMessage) => {
            if (liveEpochRef.current !== epoch) return;
            const serverContent = message.serverContent;
            if (!serverContent) return;

            if (serverContent.interrupted) {
              stopLiveAudioPlayback();
            }

            const inputChunk =
              serverContent.inputTranscription?.text ??
              serverContent.interimInputTranscription?.text;
            if (inputChunk) {
              liveLastActivityRef.current = Date.now();
              liveUserDraftRef.current = `${liveUserDraftRef.current} ${inputChunk}`
                .replace(/\s+/g, " ")
                .trim();
              setLiveUserDraft(liveUserDraftRef.current);
            }

            const outputChunk = serverContent.outputTranscription?.text;
            if (outputChunk) {
              liveCoachDraftRef.current = `${liveCoachDraftRef.current} ${outputChunk}`
                .replace(/\s+/g, " ")
                .trim();
              setLiveCoachDraft(liveCoachDraftRef.current);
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
              const userLine = liveUserDraftRef.current.trim();
              const coachLine = liveCoachDraftRef.current.trim();
              if (userLine || coachLine) {
                const nowIso = new Date().toISOString();
                setMessages((prev) => {
                  const next = [...prev];
                  if (userLine) {
                    next.push({
                      id: crypto.randomUUID(),
                      role: "user",
                      textEn: userLine,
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
              liveUserDraftRef.current = "";
              liveCoachDraftRef.current = "";
              setLiveUserDraft("");
              setLiveCoachDraft("");
            }
          },
          onerror: () => {
            // A cancelled or replaced attempt must not tear down the current one.
            if (liveEpochRef.current !== epoch) return;
            setLiveFallbackReasonAr(
              "اتصال Gemini Live اتقطع — تقدر تكمل فوراً بوضع اضغط واتكلم.",
            );
            disconnectLiveVoice();
            setCoachMode("push_to_talk");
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

      liveLastActivityRef.current = Date.now();
      liveIdleTimerRef.current = setInterval(() => {
        const now = Date.now();
        const coachSpeaking = activeOutputSourcesRef.current.size > 0;
        if (coachSpeaking) liveLastActivityRef.current = now;
        if (!isLiveIdle({ lastActivityAt: liveLastActivityRef.current, coachSpeaking, now })) return;
        disconnectLiveVoice();
        setLiveFallbackReasonAr(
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
      setLiveFallbackReasonAr(
        "تعذر تشغيل البث المباشر دلوقتي — حولناك تلقائياً لوضع اضغط واتكلم (Push-to-Talk).",
      );
      setLiveState("fallback");
      setCoachMode("push_to_talk");
    }
  };

  const handleFinalizeSession = async () => {
    if (finalizingSession || userTurnsCount === 0) return;

    if (liveState === "connected" || liveState === "connecting") {
      disconnectLiveVoice();
    }

    setFinalizingSession(true);
    try {
      const startedAt = sessionStartRef.current || Date.now();
      const durationSec = Math.max(
        15,
        Math.round((Date.now() - startedAt) / 1000),
      );
      const response = await fetch("/api/speaking/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personaId: selectedPersonaId,
          mode:
            selectedPersonaId === "ielts_examiner"
              ? "ielts_mock"
              : coachMode,
          accent,
          topic: activePersona.name,
          durationSec,
          // The first reply names the conversation, so finishing it twice saves it once.
          conversationId: messages.find((m) => m.role === "user")?.id,
          turns: messages.map((m) => ({
            role: m.role,
            textEn: m.textEn,
            createdAt: m.createdAt,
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
        toast.error(body?.error || "Could not finalize speaking session.");
        return;
      }

      setFinalizedSession(body.session);
      setFinalizedCorrections(body.corrections ?? []);
      setFinalizedWeakSounds(body.detectedWeakSounds ?? []);
      setReportRefreshCount((c) => c + 1);
      onSessionFinalized?.({
        session: body.session,
        corrections: body.corrections ?? [],
        detectedWeakSounds: body.detectedWeakSounds ?? [],
      });
      window.dispatchEvent(new CustomEvent("fluency:speaking-updated"));
      toast.success("Native Upgrade Report ready below!");
    } catch {
      toast.error("Network error while analyzing your speaking session.");
    } finally {
      setFinalizingSession(false);
    }
  };

  const isWaveActive =
    isRecording || liveState === "connected" || submittingTurn;

  return (
    <div className="space-y-6">
      {/* 1. Persona Selector Grid (4 Cards) */}
      <section aria-labelledby="persona-selector-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="persona-selector-heading"
              className="font-display text-lg font-semibold text-ink"
            >
              Choose Your Speaking Partner
            </h2>
            <p className="text-xs text-ink-muted">
              Switch scenarios anytime — each persona adapts tone, follow-ups,
              and coaching focus.
            </p>
          </div>

          <div
            className="inline-flex rounded-xl border border-border bg-surface p-1"
            role="group"
            aria-label="Accent preference"
          >
            {(["US", "UK"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => {
                  setAccent(option);
                  onAccentChange?.(option);
                }}
                className={cn(
                  "min-h-9 cursor-pointer rounded-lg px-3 text-xs font-semibold transition-colors [@media(pointer:coarse)]:min-h-11",
                  accent === option
                    ? "bg-primary text-primary-foreground"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                {option} Accent
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {personas.map((persona) => {
            const Icon = getPersonaIcon(persona.id);
            const selected = persona.id === selectedPersonaId;

            return (
              <button
                key={persona.id}
                type="button"
                aria-pressed={selected}
                onClick={() => handleSelectPersona(persona)}
                className={cn(
                  "group flex min-h-28 cursor-pointer flex-col justify-between gap-2.5 rounded-2xl border p-4 text-left transition-all",
                  selected
                    ? "border-primary bg-primary-soft/55 shadow-xs ring-1 ring-primary/30"
                    : "border-border bg-surface hover:border-border-strong hover:bg-surface-elevated",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={cn(
                      "inline-flex size-9 items-center justify-center rounded-xl border",
                      selected
                        ? "border-primary/30 bg-primary text-primary-foreground"
                        : "border-border bg-surface-muted text-primary",
                    )}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <div className="flex items-center gap-1">
                    <Badge variant={selected ? "primary" : "outline"}>
                      {persona.defaultAccent}
                    </Badge>
                  </div>
                </div>

                <div className="space-y-1">
                  <p className="font-display text-sm font-semibold leading-snug text-ink">
                    {persona.name}
                  </p>
                  <p className="text-[11px] font-medium text-primary">
                    {persona.cefrFocus}
                  </p>
                  <ArText
                    as="p"
                    className="text-xs leading-relaxed text-ink-muted"
                  >
                    {persona.subtitleAr}
                  </ArText>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Active Voice Studio Card */}
      <Card className="overflow-hidden border-border bg-surface">
        <CardHeader className="border-b border-border/70 bg-surface-elevated/60 pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant={
                    liveState === "connected"
                      ? "success"
                      : coachMode === "live"
                        ? "primary"
                        : "accent"
                  }
                  className="gap-1"
                >
                  {liveState === "connected" ? (
                    <>
                      <Radio className="size-3" aria-hidden="true" />
                      Live Voice Connected
                    </>
                  ) : coachMode === "live" ? (
                    <>
                      <Waves className="size-3" aria-hidden="true" />
                      Gemini Live Mode
                    </>
                  ) : (
                    <>
                      <Mic className="size-3" aria-hidden="true" />
                      Push-to-Talk Mode
                    </>
                  )}
                </Badge>
                <Badge variant="outline">{activePersona.name}</Badge>
              </div>
              <CardTitle className="text-lg">
                Real-Time Conversation &amp; Coaching
              </CardTitle>
              <CardDescription>
                Tap any English word in the conversation for instant Egyptian
                Arabic meanings, or hide the transcript to train your ear.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Mode Switcher */}
              <div
                className="inline-flex rounded-xl border border-border bg-surface p-1"
                role="group"
                aria-label="Speaking mode"
              >
                <button
                  type="button"
                  onClick={() => {
                    setCoachMode("live");
                  }}
                  className={cn(
                    "min-h-9 cursor-pointer rounded-lg px-3 text-xs font-semibold transition-colors [@media(pointer:coarse)]:min-h-11",
                    coachMode === "live"
                      ? "bg-primary text-primary-foreground"
                      : "text-ink-muted hover:text-ink",
                  )}
                >
                  Live Voice
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      liveState === "connected" ||
                      liveState === "connecting"
                    ) {
                      disconnectLiveVoice();
                    }
                    setCoachMode("push_to_talk");
                  }}
                  className={cn(
                    "min-h-9 cursor-pointer rounded-lg px-3 text-xs font-semibold transition-colors [@media(pointer:coarse)]:min-h-11",
                    coachMode === "push_to_talk"
                      ? "bg-primary text-primary-foreground"
                      : "text-ink-muted hover:text-ink",
                  )}
                >
                  Push-to-Talk
                </button>
              </div>

              {/* Live Transcript Toggle */}
              <div className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-1">
                {showTranscript ? (
                  <Eye className="size-4 text-primary" aria-hidden="true" />
                ) : (
                  <EyeOff className="size-4 text-ink-muted" aria-hidden="true" />
                )}
                <span className="text-xs font-medium text-ink">Transcript</span>
                <Switch
                  aria-label="Toggle live transcript"
                  checked={showTranscript}
                  onCheckedChange={setShowTranscript}
                />
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-5 p-4 sm:p-6">
          {/* Live Fallback Notice if GEMINI_API_KEY unset or unavailable */}
          {liveFallbackReasonAr ? (
            <div className="rounded-xl border border-accent/30 bg-accent-soft/60 p-3.5">
              <ArText as="p" className="text-sm font-medium text-ink">
                {liveFallbackReasonAr}
              </ArText>
            </div>
          ) : null}

          {/* Animated Motion Waveform Strip */}
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface-muted/45 px-4 py-4">
            <div
              className="flex h-12 w-full max-w-md items-center justify-center gap-1.5"
              aria-hidden="true"
            >
              {waveformLevels.map((level, idx) => {
                const targetScale = submittingTurn
                  ? 0.35 + ((idx % 4) + 1) * 0.14
                  : level;
                return (
                  <motion.span
                    key={idx}
                    className={cn(
                      "w-1.5 rounded-full transition-colors",
                      isWaveActive ? "bg-primary" : "bg-border-strong",
                    )}
                    animate={{
                      height: `${Math.round(Math.max(18, targetScale * 100))}%`,
                      opacity: isWaveActive ? 0.95 : 0.55,
                    }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { duration: 0.12, ease: "easeOut" }
                    }
                  />
                );
              })}
            </div>

            {coachMode === "live" ? (
              <div className="flex flex-wrap items-center justify-center gap-3">
                {liveState === "connected" ? (
                  <Button
                    type="button"
                    variant="danger"
                    size="md"
                    onClick={disconnectLiveVoice}
                  >
                    <PhoneOff className="size-4" aria-hidden="true" />
                    End Live Audio
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    disabled={liveState === "connecting"}
                    onClick={startLiveVoiceSession}
                  >
                    {liveState === "connecting" ? (
                      <>
                        <Loader2
                          className="size-4 animate-spin"
                          aria-hidden="true"
                        />
                        Connecting Gemini Live…
                      </>
                    ) : (
                      <>
                        <Radio className="size-4" aria-hidden="true" />
                        Start Live Voice
                      </>
                    )}
                  </Button>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {isRecording ? (
                  <>
                    <Button
                      type="button"
                      variant="danger"
                      size="lg"
                      onClick={() => stopPttRecording(false)}
                    >
                      <Square className="size-4" aria-hidden="true" />
                      Stop &amp; Send ({formatTimer(recordingSec)})
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="md"
                      onClick={() => stopPttRecording(true)}
                    >
                      <MicOff className="size-4" aria-hidden="true" />
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    disabled={submittingTurn}
                    onClick={startPttRecording}
                  >
                    {submittingTurn ? (
                      <>
                        <Loader2
                          className="size-4 animate-spin"
                          aria-hidden="true"
                        />
                        Coach is replying…
                      </>
                    ) : (
                      <>
                        <Mic className="size-4" aria-hidden="true" />
                        Tap to Speak (Push-to-Talk)
                      </>
                    )}
                  </Button>
                )}
              </div>
            )}

            {micWarning ? (
              <p className="text-center text-xs font-medium text-accent-ink">
                {micWarning}
              </p>
            ) : null}
          </div>

          {/* Conversation Thread (Transcript Toggleable) */}
          <div className="max-h-96 space-y-3 overflow-y-auto rounded-2xl border border-border bg-canvas/55 p-3.5 sm:p-4">
            {messages.map((msg) => {
              const isUser = msg.role === "user";

              return (
                <div
                  key={msg.id}
                  className={cn(
                    "flex flex-col gap-1.5",
                    isUser ? "items-end" : "items-start",
                  )}
                >
                  <div
                    className={cn(
                      "max-w-[92%] space-y-2 rounded-2xl border px-4 py-3 sm:max-w-[82%]",
                      isUser
                        ? "border-primary/25 bg-primary-soft/65 text-ink"
                        : "border-border bg-surface text-ink shadow-2xs",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                        {isUser ? "You" : activePersona.name}
                      </span>

                      {!isUser ? (
                        <AudioButton
                          text={msg.textEn}
                          accent={accent}
                          label="Listen"
                          size="sm"
                          variant="soft"
                        />
                      ) : null}
                    </div>

                    {showTranscript ? (
                      <InteractiveText
                        text={msg.textEn}
                        sourceType="speaking"
                        className="text-sm leading-relaxed [&_p]:m-0"
                      />
                    ) : (
                      <div className="flex items-center gap-2 rounded-xl border border-dashed border-border bg-surface-muted/50 px-3 py-2 text-xs text-ink-muted">
                        <Volume2
                          className="size-3.5 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <span>
                          {isUser
                            ? "Your spoken turn was captured (transcript hidden)."
                            : "Audio-first mode — tap Listen above or toggle Transcript ON."}
                        </span>
                      </div>
                    )}

                    {msg.tipAr ? (
                      <div className="rounded-xl border border-accent/25 bg-accent-soft/55 px-3 py-2">
                        <ArText as="p" className="text-xs font-medium text-ink">
                          {msg.tipAr}
                        </ArText>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}

            {(liveUserDraft || liveCoachDraft) && showTranscript ? (
              <div className="space-y-2 rounded-xl border border-dashed border-primary/30 bg-primary-soft/30 p-3 text-xs">
                {liveUserDraft ? (
                  <EnText as="p" className="text-ink">
                    <strong>You (live):</strong> {liveUserDraft}
                  </EnText>
                ) : null}
                {liveCoachDraft ? (
                  <EnText as="p" className="text-primary">
                    <strong>Coach (live):</strong> {liveCoachDraft}
                  </EnText>
                ) : null}
              </div>
            ) : null}

            <div ref={messagesEndRef} />
          </div>

          {/* Text Input Fallback + Quick Prompts */}
          <div className="space-y-2.5">
            <form
              onSubmit={handleSendTextTurn}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <Input
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                placeholder="Or type your English reply here to practice phrasing…"
                aria-label="Type your English response"
                disabled={submittingTurn || isRecording}
                dir="ltr"
              />
              <Button
                type="submit"
                variant="secondary"
                disabled={!draftText.trim() || submittingTurn || isRecording}
                className="shrink-0"
              >
                <Send className="size-4" aria-hidden="true" />
                Send Turn
              </Button>
            </form>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-ink-muted">
                Quick try:
              </span>
              {PERSONA_QUICK_STARTERS[selectedPersonaId].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  disabled={submittingTurn || isRecording}
                  onClick={() => setDraftText(sample)}
                  className="min-h-8 cursor-pointer rounded-full border border-border bg-surface-muted/70 px-2.5 py-1 text-left text-[11px] text-ink-muted transition-colors hover:border-border-strong hover:text-ink"
                >
                  &ldquo;{sample.length > 52 ? `${sample.slice(0, 52)}…` : sample}&rdquo;
                </button>
              ))}
            </div>
          </div>

          {/* Finalize Session Action Bar */}
          <div className="flex flex-col gap-3 border-t border-border/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <BookOpenCheck className="size-4 text-primary" aria-hidden="true" />
              <span>
                {userTurnsCount === 0
                  ? "Send at least 1 spoken or typed turn to unlock your Native Upgrade Report."
                  : `${userTurnsCount} user ${userTurnsCount === 1 ? "turn" : "turns"} ready to analyze for upgrades & weak sounds.`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleResetConversation}
                disabled={submittingTurn || isRecording}
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                New Chat
              </Button>

              <Button
                type="button"
                variant="primary"
                size="md"
                disabled={userTurnsCount === 0 || finalizingSession}
                onClick={handleFinalizeSession}
              >
                {finalizingSession ? (
                  <>
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    Generating Upgrade Report…
                  </>
                ) : (
                  <>
                    <Sparkles className="size-4" aria-hidden="true" />
                    End Session &amp; Get Upgrade Report
                  </>
                )}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 3. Post-Session Native Upgrade Report & Error Log (when embedded standalone) */}
      {showErrorLog ? (
        <ErrorLog
          activeSession={finalizedSession}
          activeCorrections={finalizedCorrections}
          detectedWeakSounds={finalizedWeakSounds}
          accent={accent}
          refreshTrigger={reportRefreshCount}
        />
      ) : null}
    </div>
  );
}
