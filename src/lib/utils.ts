import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { VocabMeaning, VocabType } from "@/lib/types/domain";

/**
 * Merges Tailwind CSS class names with clsx and tailwind-merge deduplication.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Words that end a phrasal verb: "circle back", "look forward to". */
const PARTICLES = new Set(
  "about across after along apart around aside away back by down for forward in into off on out over through to together up with".split(" "),
);

/**
 * Infers a vocabulary type from the part of speech of the term's first meaning. Without one,
 * only a short phrase that ends like a phrasal verb is called that; the rest is a `phrase`.
 */
export function inferVocabType(
  term: string,
  meanings?: readonly Pick<VocabMeaning, "partOfSpeech">[],
): VocabType {
  const words = term.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return "word";
  const partOfSpeech = meanings?.[0]?.partOfSpeech?.toLowerCase() ?? "";
  if (partOfSpeech.includes("phrasal")) return "phrasal_verb";
  if (partOfSpeech.includes("idiom")) return "idiom";
  if (partOfSpeech.includes("slang")) return "slang";
  if (partOfSpeech && !partOfSpeech.includes("verb")) return "phrase";
  return words.length <= 3 && PARTICLES.has(words[words.length - 1]) ? "phrasal_verb" : "phrase";
}

/** The type of a saved word once its meanings are known. A type that is not just the guess from its term stays. */
export function refineVocabType(
  saved: { term: string; type: VocabType },
  meanings: readonly Pick<VocabMeaning, "partOfSpeech">[],
): VocabType {
  return saved.type === inferVocabType(saved.term) ? inferVocabType(saved.term, meanings) : saved.type;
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
