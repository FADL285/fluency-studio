import type { VocabItemDto, WordLookupResponse } from "@/lib/types/domain";

/** Text the app writes when the AI was unavailable while saving: not a real meaning. */
const PLACEHOLDER_TEXT = /GEMINI_API_KEY|تعبير إنجليزي مهم في السياق ده|تعبير محفوظ (من السياق|للمراجعة):/;

/**
 * Answers a lookup from the learner's own saved word, so tapping it again costs
 * no AI call. Returns `null` when the saved word has no real meaning to show.
 */
export function lookupFromVault(item: VocabItemDto): WordLookupResponse | null {
  if (!item.primaryMeaningAr.trim()) return null;
  if (PLACEHOLDER_TEXT.test(`${item.primaryMeaningAr} ${item.nuanceAr ?? ""}`)) return null;

  return {
    term: item.term,
    normalizedLemma: item.normalizedLemma,
    ipa: item.ipa ?? "",
    contextMeaningAr: item.primaryMeaningAr,
    contextExplanationAr: item.nuanceAr ?? "",
    allMeanings: item.allMeanings,
    collocations: [],
    cefrLevel: item.cefrLevel ?? undefined,
    alreadySaved: true,
    existingItemId: item.id,
    lookupStruggleCount: item.lookupStruggleCount,
    cached: false,
    source: "vault",
  };
}
