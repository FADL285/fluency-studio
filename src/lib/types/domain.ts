export type CefrLevel = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";
/** `phrase` is any other multi-word expression, such as "scope creep". */
export type VocabType = "word" | "idiom" | "phrasal_verb" | "phrase" | "slang" | "correction";
export type RegisterType = "formal" | "work_safe" | "casual_only";
/**
 * `vocab` is the recognition card (English -> meaning). `vocab_reverse` (meaning -> English)
 * and `vocab_listen` (audio -> word) are recall cards for the same word, see `lib/fsrs/siblings`.
 */
export type FsrsItemType =
  | "vocab"
  | "vocab_reverse"
  | "vocab_listen"
  | "grammar"
  | "correction";
export type FsrsRatingKey = "again" | "hard" | "good" | "easy";
export type AccentPreference = "US" | "UK";
export type IeltsTrack = "general" | "academic";

export interface VocabMeaning {
  partOfSpeech: string;
  meaningAr: string;
  nuanceAr?: string;
  exampleEn: string;
  exampleAr?: string;
}

export interface VocabExample {
  sentenceEn: string;
  meaningAr: string;
  contextTag?: "everyday" | "tech" | "ielts" | "slang";
}

export interface SourceContext {
  sentence: string;
  sourceType: string;
  sourceUrl?: string;
  timestampSec?: number;
  capturedAt: string;
}

export interface VocabItemDto {
  id: string;
  userId: string;
  term: string;
  normalizedLemma: string;
  type: VocabType;
  register: RegisterType | null;
  region: "US" | "UK" | "Both";
  ipa: string | null;
  primaryMeaningAr: string;
  allMeanings: VocabMeaning[];
  nuanceAr: string | null;
  mnemonicAr: string | null;
  examples: VocabExample[];
  cefrLevel: CefrLevel | null;
  tags: string[];
  sourceType: string;
  sourceUrl: string | null;
  sourceContexts: SourceContext[];
  lookupStruggleCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface GrammarMiniQuizItem {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanationAr: string;
}

export interface GrammarNoteDto {
  id: string;
  userId: string | null;
  title: string;
  cefrLevel: CefrLevel;
  explanationAr: string;
  commonMistakesAr: string;
  examples: VocabExample[];
  youtubeVideoId?: string | null;
  miniQuiz: GrammarMiniQuizItem[];
  sourceType: string;
  createdAt: string;
}

export interface FsrsCardDto {
  id: string;
  userId: string;
  itemType: FsrsItemType;
  itemId: string;
  state: number;
  due: string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  lastReview: string | null;
}

export interface FsrsDueCardView {
  card: FsrsCardDto;
  vocab?: VocabItemDto;
  grammar?: GrammarNoteDto;
  previewIntervals: Record<FsrsRatingKey, string>;
}

export interface WordLookupResponse {
  term: string;
  normalizedLemma: string;
  ipa: string;
  contextMeaningAr: string;
  contextExplanationAr: string;
  allMeanings: VocabMeaning[];
  collocations: string[];
  cefrLevel?: CefrLevel;
  alreadySaved: boolean;
  existingItemId?: string;
  lookupStruggleCount?: number;
  cached: boolean;
  /** "vault": the learner's saved meaning, not an explanation of this sentence. */
  source?: "vault" | "ai";
  /** Why the AI did not explain the word; the meaning is then empty or the saved one. */
  unavailableAr?: string;
}

export interface HighlightActionResponse {
  action: "ask_ai" | "more_examples" | "practice_now";
  selection: string;
  answerAr: string;
  examples?: VocabExample[];
  microDrill?: {
    type: "fill_blank" | "rewrite";
    promptEn: string;
    hintAr: string;
    answerEn: string;
    explanationAr: string;
  };
  cached: boolean;
  /** A generic template, because the AI did not answer: not worth saving as a meaning. */
  fallback?: boolean;
}

export interface CaptureResponse {
  status: "created" | "deduplicated";
  item: VocabItemDto;
  card: FsrsCardDto;
  toastMessage: string;
}

export interface UserProfileDto {
  isOwner: boolean;
  inviteOnlyMode: boolean;
  userId: string;
  name: string;
  email: string;
  cefrBySkill: Record<string, CefrLevel>;
  targetIeltsBand: number;
  dailyGoalMinutes: number;
  preferredAccent: AccentPreference;
  ieltsTrack: IeltsTrack;
  isDemoMode: boolean;
}

export interface DailyPlanSummary {
  /** Cards to review today: due reviews plus the new cards today's limit still allows. */
  dueCardsCount: number;
  /** Of those, cards already reviewed today that are back after a short learning step. */
  secondLookCount?: number;
  /** Conversations and journal entries finished today. */
  talksToday?: number;
  /** Of those, the conversations. */
  conversationsToday?: number;
  /** Due new cards held back by the daily limit; they come in over the next days. */
  newCardsWaiting?: number;
  /** The learner's daily new-card limit. */
  newCardsPerDay?: number;
  streakCount: number;
  weeklyMinutes: number;
  estimatedIeltsBand: number;
  weaknessFocusAr: string;
  /** All cards the learner owns (due or not), to tell "empty vault" from "all caught up". */
  totalCardsCount?: number;
  /** False until the learner's first review ever, so Today can lead them to it. */
  hasReviewed?: boolean;
  /** False until an IELTS attempt or benchmark exists, so the UI can hide a guessed band. */
  hasBandEvidence?: boolean;
  /** The next lesson of the A1–C2 path; null while the level isn't set, or when none is left. */
  pathLesson?: { unitId: string; title: string; cefrLevel: CefrLevel } | null;
  /** The learner's own courses; null when course data could not be loaded. */
  courseHome?: {
    courseCount: number;
    continueLesson: {
      courseId: string;
      courseTitle: string;
      lessonId: string;
      lessonTitle: string;
      dueCount: number;
      itemCount: number;
    } | null;
    /** The quiz taken today, or one that is ready: every item of its lesson was met in Review. */
    quiz?: { lessonId: string; lessonTitle: string; done: boolean } | null;
  } | null;
}
