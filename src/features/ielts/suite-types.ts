
import * as React from "react";
import type { BenchmarkDueStatus } from "@/lib/ielts/scoring";
import type { BandEstimatorDto } from "@/lib/ielts/types";
import type {
  BenchmarkQuestionSetDto,
  IeltsListeningDrillDto,
  IeltsReadingDrillDto,
  IeltsSpeakingPromptDto,
  IeltsWritingPromptDto,
} from "@/lib/ielts/content";
import type {
  BenchmarkTestDto,
  IeltsAttemptDto,
  WeaknessInsightDto,
} from "@/lib/ielts/types";
import type { IeltsTrack } from "@/lib/types/domain";


export type IeltsTabKey = "writing" | "speaking" | "placement" | "estimator";

interface SpeechRecognitionAlternativeLike {
  transcript?: string;
}

interface SpeechRecognitionResultLike {
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  /** Index of the first result that changed in this event. */
  resultIndex?: number;
  results?: ArrayLike<SpeechRecognitionResultLike>;
}

export interface BrowserSpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export type SpeechRecognitionCtor = new () => BrowserSpeechRecognitionLike;

export interface IeltsPayloadResponse {
  track: IeltsTrack;
  targetBand: number;
  prompts: {
    writing: IeltsWritingPromptDto[];
    speaking: IeltsSpeakingPromptDto[];
    reading: IeltsReadingDrillDto[];
    listening: IeltsListeningDrillDto[];
  };
  attempts: IeltsAttemptDto[];
  bandEstimator: BandEstimatorDto;
  topGaps: WeaknessInsightDto[];
}

export interface BenchmarksPayloadResponse {
  benchmarks: BenchmarkTestDto[];
  dueInfo: BenchmarkDueStatus;
  questionSets: BenchmarkQuestionSetDto[];
}

export interface SpeakingGradeResult {
  overallBand: number;
  criteria: {
    fluencyCoherence: number;
    lexicalResource: number;
    grammaticalRangeAccuracy: number;
    pronunciation: number;
  };
  feedbackAr: string;
  lineByLineFixes: Array<{
    original: string;
    improved: string;
    reasonAr: string;
  }>;
  band85ModelAnswer: string;
}

export interface DrillGradeResult {
  section: "reading" | "listening";
  score: number;
  total: number;
  overallBand: number;
  feedbackAr: string;
  results: Array<{
    questionId: string;
    userAnswer: string;
    correctAnswer: string;
    isCorrect: boolean;
    explanationAr: string;
  }>;
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** State and actions the IELTS suite shares with every tab. */
export interface IeltsShared {
  ieltsData: IeltsPayloadResponse | null;
  setIeltsData: React.Dispatch<React.SetStateAction<IeltsPayloadResponse | null>>;
  benchmarksData: BenchmarksPayloadResponse | null;
  setBenchmarksData: React.Dispatch<React.SetStateAction<BenchmarksPayloadResponse | null>>;
  track: IeltsTrack;
  setTrack: React.Dispatch<React.SetStateAction<IeltsTrack>>;
  loadAll: () => Promise<void>;
  refreshSession: () => Promise<void>;
  openAiTutor: () => void;
  setActiveTab: (tab: IeltsTabKey) => void;
  bandEstimator: BandEstimatorDto | undefined;
  benchmarks: BenchmarkTestDto[];
  dueInfo: BenchmarkDueStatus | undefined;
}
