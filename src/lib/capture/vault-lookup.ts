import { hasSavedMeaning, savedAnalysis } from "@/lib/ai/placeholder";
import type { VocabItemDto, WordLookupResponse } from "@/lib/types/domain";

/**
 * Answers a lookup from the learner's own saved word, so tapping it again costs
 * no AI call. Returns `null` when the saved word has no real meaning to show.
 */
export function lookupFromVault(item: VocabItemDto): WordLookupResponse | null {
  if (!hasSavedMeaning(item)) return null;

  const { nuanceAr, allMeanings } = savedAnalysis(item);
  return {
    term: item.term,
    normalizedLemma: item.normalizedLemma,
    ipa: item.ipa ?? "",
    contextMeaningAr: item.primaryMeaningAr,
    contextExplanationAr: nuanceAr ?? "",
    allMeanings,
    collocations: [],
    cefrLevel: item.cefrLevel ?? undefined,
    alreadySaved: true,
    existingItemId: item.id,
    lookupStruggleCount: item.lookupStruggleCount,
    cached: false,
    source: "vault",
  };
}
