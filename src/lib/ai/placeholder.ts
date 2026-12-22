import type { VocabItemDto } from "@/lib/types/domain";

/** Text the app writes when the AI was unavailable while saving: not a real meaning. */
const PLACEHOLDER_MEANING = /تعبير إنجليزي مهم في السياق ده|تعبير محفوظ (من السياق|للمراجعة):/;
const PLACEHOLDER_NUANCE = /GEMINI_API_KEY|خلصت طلبات الـ AI|تقدر تراجعه في الفلاش كاردز/;

/** Whether a saved word holds a real meaning, not text written while the AI was down. */
export function hasSavedMeaning(item: Pick<VocabItemDto, "primaryMeaningAr">): boolean {
  return item.primaryMeaningAr.trim() !== "" && !PLACEHOLDER_MEANING.test(item.primaryMeaningAr);
}

/**
 * The saved explanation, without placeholder text. A learner's own meaning can sit
 * next to a placeholder nuance, and the meanings list saved with it is filler too.
 */
export function savedAnalysis(
  item: Pick<VocabItemDto, "nuanceAr" | "allMeanings">,
): Pick<VocabItemDto, "allMeanings"> & { nuanceAr: string | null } {
  if (item.nuanceAr && PLACEHOLDER_NUANCE.test(item.nuanceAr)) {
    return { nuanceAr: null, allMeanings: [] };
  }
  return { nuanceAr: item.nuanceAr ?? null, allMeanings: item.allMeanings };
}
