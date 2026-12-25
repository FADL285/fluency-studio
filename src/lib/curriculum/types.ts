import type { CefrLevel, RegisterType, VocabExample } from "@/lib/types/domain";

export type LearningTrackId = "general" | "business_tech" | "slang" | "expressions";

/** What an `expressions` unit teaches: figurative idioms, or fixed word pairs like "safe and sound". */
export type ExpressionKind = "idiom" | "binomial";

export interface CurriculumVocabSeed {
  term: string;
  ipa: string;
  meaningAr: string;
  register?: RegisterType;
  region?: "US" | "UK" | "Both";
  formalContrastEn?: string;
  /** The situation the expression is said in. */
  whenAr?: string;
  /** The dictionary entry for the expression, so the learner can check it. */
  dictionaryUrl?: string;
  exampleEn: string;
  exampleAr: string;
}

interface CurriculumQuizSeed {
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
  expressionKind?: ExpressionKind;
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
