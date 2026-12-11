import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { VocabType } from "@/lib/types/domain";

/**
 * Merges Tailwind CSS class names with clsx and tailwind-merge deduplication.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Infers a vocabulary type from the surface form of an English term or phrase.
 */
export function inferVocabType(term: string): VocabType {
  const words = term.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return "word";
  if (words.length <= 3) return "phrasal_verb";
  return "idiom";
}

/**
 * Normalizes a learner's drill response for lenient comparison against a target sentence.
 */
export function normalizePracticeText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[.,!?;:]+$/g, "")
    .replace(/\s+/g, " ");
}
