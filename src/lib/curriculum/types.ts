import type { CefrLevel, RegisterType, VocabExample } from "@/lib/types/domain";

export type LearningTrackId = "general" | "business_tech" | "slang";

export interface CurriculumVocabSeed {
  term: string;
  ipa: string;
  meaningAr: string;
  register?: RegisterType;
  region?: "US" | "UK" | "Both";
  formalContrastEn?: string;
  exampleEn: string;
  exampleAr: string;
}

export interface CurriculumQuizSeed {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanationAr: string;
}

export interface CurriculumUnitDto {
  id: string;
  slug: string;
  track: LearningTrackId;
  cefrLevel: CefrLevel;
  orderIndex: number;
  title: string;
  descriptionAr: string;
  grammarFocus: string;
  grammarExplanationAr: string;
  commonMistakesAr: string;
  ipaFocus: string;
  sourceReferences: Array<{ label: string; url: string }>;
  youtubeVideoId?: string;
  vocab: CurriculumVocabSeed[];
  examples: VocabExample[];
  quiz: CurriculumQuizSeed[];
  status?: "not_started" | "in_progress" | "completed";
  percentComplete?: number;
  quizScore?: number | null;
}

export interface BusinessWritingPrompt {
  id: string;
  category: "slack_update" | "pr_review" | "design_doc" | "stakeholder_email";
  title: string;
  scenarioAr: string;
  draftPlaceholder: string;
}
