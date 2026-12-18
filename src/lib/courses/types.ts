import type { GrammarNoteDto, VocabItemDto } from "@/lib/types/domain";

export interface CourseProgressCounts {
  wordCount: number;
  grammarCount: number;
  /** Cards from this course/lesson that are due now. */
  dueCount: number;
  /** Cards the learner already remembers for a week or more. */
  learnedCount: number;
}

export interface CourseSummaryDto extends CourseProgressCounts {
  id: string;
  title: string;
  provider: string | null;
  lessonCount: number;
  lastLesson: { id: string; title: string } | null;
  updatedAt: string;
}

export interface LessonSummaryDto extends CourseProgressCounts {
  id: string;
  courseId: string;
  title: string;
  position: number;
  updatedAt: string;
}

export interface CourseDetailDto {
  course: CourseSummaryDto;
  lessons: LessonSummaryDto[];
}

export interface LessonDetailDto {
  lesson: LessonSummaryDto;
  course: { id: string; title: string };
  words: VocabItemDto[];
  grammar: GrammarNoteDto[];
}

export interface AddWordsResult {
  added: number;
  alreadySaved: number;
  failed: string[];
  /** Exact terms of the failed words, for matching them back to their input. */
  failedTerms?: string[];
}

export interface ContinueLessonDto {
  courseId: string;
  courseTitle: string;
  lessonId: string;
  lessonTitle: string;
  dueCount: number;
  itemCount: number;
}

/** A word or phrase pulled out of class slides, before the learner saves it. */
export interface ImportedWord {
  term: string;
  meaningAr: string;
  exampleEn: string;
}

/** A grammar rule pulled out of class slides, before the learner saves it. */
export interface ImportedGrammar {
  title: string;
  explanationAr: string;
  examples: string[];
}

/** What the AI found in one session's slides; nothing is saved yet. */
export interface SessionImportPreview {
  /** False when the AI judged the source isn't English learning material. */
  isLessonMaterial: boolean;
  sessionTitle: string;
  words: ImportedWord[];
  grammar: ImportedGrammar[];
}

export interface SessionImportResult {
  lessonId: string;
  wordsAdded: number;
  wordsAlreadySaved: number;
  grammarAdded: number;
  /** Items that didn't save, returned whole so the learner can retry into the same lesson. */
  failedWords: ImportedWord[];
  failedGrammar: ImportedGrammar[];
}
