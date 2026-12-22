import type { AccentPreference, CefrLevel } from "@/lib/types/domain";

export type SpeakingPersonaId =
  | "casual_friend"
  | "swe_interviewer"
  | "everyday_life"
  | "ielts_examiner";

export interface SpeakingPersona {
  id: SpeakingPersonaId;
  name: string;
  subtitleAr: string;
  defaultAccent: AccentPreference;
  cefrFocus: string;
  systemPromptHint: string;
  starterPromptEn: string;
}

export interface SpeakingTurnMessage {
  role: "user" | "coach";
  textEn: string;
  createdAt: string;
}

export interface SpeakingCorrectionDto {
  id: string;
  sessionId?: string | null;
  userSentence: string;
  correctedSentence: string;
  errorType: "grammar" | "vocab" | "phrasing" | "pronunciation";
  explanationAr: string;
  severity: "low" | "medium" | "high";
  savedToFsrs?: boolean;
  createdAt: string;
}

export interface WeakSoundRecordDto {
  id: string;
  phonemeOrPattern: string;
  label: string;
  exampleWord: string;
  tipAr: string;
  errorCount: number;
  masteryScore: number;
  drillSentences: string[];
  lastPracticedAt: string | null;
}

export interface JournalEntryDto {
  id: string;
  promptEn: string;
  entryText: string;
  correctedText: string;
  feedbackAr: string;
  keyTakeaways: Array<{
    phrase: string;
    meaningAr: string;
    explanationAr: string;
  }>;
  cefrEstimate: CefrLevel;
  mood?: string | null;
  createdAt: string;
}

export interface SpeakingSessionDto {
  id: string;
  topic: string;
  mode: "live" | "push_to_talk" | "ielts_mock" | "text";
  accent: AccentPreference;
  personaId: SpeakingPersonaId;
  transcript: string;
  durationSec: number;
  estimatedBand: number;
  cefrEstimate: CefrLevel;
  feedbackAr: string;
  createdAt: string;
}
