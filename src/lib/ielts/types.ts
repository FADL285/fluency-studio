import type { CefrLevel, IeltsTrack } from "@/lib/types/domain";

export type CefrOrPreA1 = "Pre-A1" | CefrLevel;

export interface EfSetMappingResult {
  score100: number;
  cefrLevel: CefrOrPreA1;
  ieltsBandEquiv: number;
  description: string;
}

export interface BenchmarkTestDto {
  id: string;
  source: "built_in_efset_quick" | "built_in_efset_full" | "external_efset" | "ielts_official" | "placement" | "other";
  title: string;
  testDate: string;
  overallScore100: number | null;
  cefrLevel: CefrLevel;
  ieltsEquiv: number;
  skillScores: Record<string, number>;
  certificateUrl?: string | null;
  notes?: string | null;
}

export interface IeltsWritingGradingResult {
  overallBand: number;
  criteria: {
    taskResponse: number;
    coherenceCohesion: number;
    lexicalResource: number;
    grammaticalRangeAccuracy: number;
  };
  feedbackAr: string;
  lineByLineFixes: Array<{
    original: string;
    improved: string;
    reasonAr: string;
  }>;
  band85Rewrite: string;
}

export interface IeltsAttemptDto {
  id: string;
  track: IeltsTrack;
  section: "writing_t1" | "writing_t2" | "speaking" | "reading" | "listening";
  prompt: string;
  userResponse: string;
  bandScore: number;
  criteriaScores: Record<string, number>;
  feedbackAr: string;
  modelAnswer?: string;
  lineByLineFixes?: { original: string; improved: string; reasonAr: string }[];
  createdAt: string;
}

export interface AssistantMessageDto {
  id: string;
  role: "user" | "assistant";
  content: string;
  suggestedVocab?: Array<{
    term: string;
    meaningAr: string;
    exampleEn: string;
  }>;
  citations?: string[];
  createdAt: string;
}

export interface WeaknessInsightDto {
  id: string;
  category: "grammar" | "pronunciation" | "ielts" | "vocab";
  title: string;
  summaryAr: string;
  priorityScore: number;
  exampleMistakes: string[];
  recommendedAction: string;
  route: string;
}

export interface BandEstimatorDto {
  overallBand: number;
  targetBand: number;
  gapToTarget: number;
  bySkill: {
    reading: number;
    listening: number;
    writing: number;
    speaking: number;
  };
  criteriaAverages: {
    taskResponse: number;
    coherenceCohesion: number;
    lexicalResource: number;
    grammaticalRangeAccuracy: number;
  };
}

export interface AssistantSnapshotSummary {
  /** Null until the learner picks a level or takes a test. */
  overallCefr: CefrLevel | null;
  estimatedIeltsBand: number;
  targetIeltsBand: number;
  ieltsTrack: IeltsTrack;
  dueCardsCount: number;
  lapsedCardsCount: number;
  struggleVocabCount: number;
  topWeakSoundsCount: number;
  correctionsCount: number;
  vocabCount: number;
  curriculumCompletedCount: number;
  curriculumTotalCount: number;
  latestBenchmarkScore: number | null;
  benchmarkDue: boolean;
}
