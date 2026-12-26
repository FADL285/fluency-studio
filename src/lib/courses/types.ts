import type { CefrLevel, FsrsItemType, GrammarNoteDto, VocabItemDto } from "@/lib/types/domain";

export interface CourseProgressCounts {
  wordCount: number;
  grammarCount: number;
  /** Cards from this course/lesson that are due now. */
  dueCount: number;
  /** Items never answered in Review yet. */
  newCount: number;
  /** Cards the learner already remembers for a week or more. */
  learnedCount: number;
}

/** A word or rule a quiz asked about. */
export interface QuizItem {
  itemType: Extract<FsrsItemType, "vocab" | "grammar">;
  itemId: string;
}

export interface LessonQuizResult {
  /** Questions answered right at the first try. */
  correct: number;
  total: number;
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
  /** The last quiz taken on this lesson, or null. */
  lastQuiz: LessonQuizResult | null;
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

/** The lesson quiz on Today: the one taken today, or the next lesson that is ready for one. */
export interface TodayQuizDto {
  lessonId: string;
  lessonTitle: string;
  done: boolean;
}

/** A word or phrase pulled out of class slides, before the learner saves it. */
/** How an imported item relates to what the learner already has. */
/**
 * new: not in the learner's items. saved / known: the same entry is already in
 * review (known = remembered 3+ weeks). similar: looks like an inflection of a
 * saved word ("scared" / "scar") but that can't be proven, so the learner decides.
 */
export type ImportItemStatus = "new" | "saved" | "known" | "similar";

export interface ImportedWord {
  term: string;
  meaningAr: string;
  exampleEn: string;
  ipa?: string;
  cefrLevel?: CefrLevel;
  /** Set by the preview: new, already in review, or already remembered well. */
  status?: ImportItemStatus;
  /** The learner's existing item when status isn't "new". */
  existingId?: string;
  /** The existing item's term, when it matched a different form ("worried about"). */
  existingTerm?: string;
}

/** A grammar rule pulled out of class slides, before the learner saves it. */
export interface ImportedGrammar {
  title: string;
  explanationAr: string;
  examples: string[];
  status?: ImportItemStatus;
  existingId?: string;
  existingTitle?: string;
}

/** Where an import is saved: straight into review, or as a lesson in a course. */
export type ImportDestination =
  | { type: "review" }
  | { type: "course"; courseId: string; lessonId?: string };

/** What the AI found in one session's slides; nothing is saved yet. */
export interface SessionImportPreview {
  /** False when the AI judged the source isn't English learning material. */
  isLessonMaterial: boolean;
  sessionTitle: string;
  words: ImportedWord[];
  grammar: ImportedGrammar[];
}

export interface SessionImportResult {
  /** Null when the import went straight into review. */
  lessonId: string | null;
  /** Items the learner already had and that were linked to the lesson. */
  linked: number;
  wordsAdded: number;
  wordsAlreadySaved: number;
  grammarAdded: number;
  /** Items the learner already had, left as they are (saving straight to review). */
  skipped: number;
  /** Items that didn't save, returned whole so the learner can retry into the same lesson. */
  failedWords: ImportedWord[];
  failedGrammar: ImportedGrammar[];
}
