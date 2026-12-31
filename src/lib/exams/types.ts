import type { ExamInput, RetakeAnswer } from "@/lib/exams/schemas";
import type { CefrLevel } from "@/lib/types/domain";

interface ExamRetakeDto {
  id: string;
  answers: RetakeAnswer[];
  createdAt: string;
}

export interface ExamDto extends ExamInput {
  id: string;
  course: { id: string; title: string } | null;
  /** The newest first. */
  retakes: ExamRetakeDto[];
}

export interface ExamSummaryDto {
  id: string;
  title: string;
  takenOn: string;
  score: string;
  course: { id: string; title: string } | null;
  questionCount: number;
  mistakeCount: number;
  retakeCount: number;
  /** Mistakes of the exam said right in the last retake; null before the first one. */
  fixedCount: number | null;
}

/** A result of a general test such as EF SET or IELTS, kept with the placement tests. */
export interface LevelTestDto {
  id: string;
  title: string;
  takenOn: string;
  score: number | null;
  cefrLevel: CefrLevel;
}
