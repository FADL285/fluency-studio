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

/** The coach reads this many last messages of a conversation. */
export const MAX_HISTORY_TURNS = 40;
/** The longest conversation that is saved with its real length. */
export const MAX_CONVERSATION_SEC = 7200;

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

/** Two words that differ only in the sound: the one that has it, then the one it gets mixed up with. */
export type SoundPair = readonly [withSound: string, mixedUpWith: string];

export interface WeakSoundRecordDto {
  id: string;
  phonemeOrPattern: string;
  label: string;
  exampleWord: string;
  tipAr: string;
  errorCount: number;
  masteryScore: number;
  /** Empty for a sound that no pair of words shows, like word stress. */
  pairs: SoundPair[];
  drillSentences: string[];
  lastPracticedAt: string | null;
}

/** One word of a recording, as the AI heard it. */
export interface CheckedWord {
  word: string;
  right: boolean;
  /** What it sounded like instead, when the AI could tell. */
  heardAs: string | null;
}

export interface SoundCheckDto {
  words: CheckedWord[];
  /** Share of the words that came out right, 0 to 100. */
  score: number;
  tipAr: string | null;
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

/**
 * The mode of a saved shadowing practice. Its minutes count as speaking, but the learner repeats
 * someone else's words: it has no level, and it is not one of the day's conversations.
 */
export const SHADOWING_MODE = "shadowing";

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
