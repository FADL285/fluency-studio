import type { VocabExample, VocabItemDto, VocabMeaning } from "@/lib/types/domain";

/**
 * Filler that earlier versions saved as a word's explanation when the AI did not answer.
 * New words are saved with an empty meaning instead (see `hasSavedMeaning`), but older rows
 * still hold these texts until `fillPendingExplanations` replaces them. The patterns match whole
 * templates by their start or end, so a real explanation that quotes one is left alone. The first
 * two also run in Postgres, so keep to syntax that JavaScript and Postgres share.
 */
export const PLACEHOLDER_MEANING =
  /^تعبير إنجليزي مهم في السياق ده \("|^تعبير إنجليزي من القراءة$|^تعبير محفوظ (من السياق|للمراجعة): "(?!Note from )/;
export const PLACEHOLDER_NUANCE = /ضيف GEMINI_API_KEY لو حابب تحليل AI مباشر لأي كلمة جديدة، أو احفظه في خزنتك لمراجعته بالـ FSRS\.$|ولو حفظته دلوقتي هيتحدّث بالشرح الكامل لما تحفظه تاني\.$|^تقدر تراجعه في الفلاش كاردز أو تطلب له أمثلة زيادة من الذكاء الاصطناعي\.$/;
const PLACEHOLDER_EXAMPLE = /^(مثال مباشر من السياق اللي ظهرت|السياق الأصلي اللي حفظت)/;

/** Whether a saved word has a real meaning. Without one it is waiting for the AI to explain it. */
export function hasSavedMeaning(item: Pick<VocabItemDto, "primaryMeaningAr">): boolean {
  return item.primaryMeaningAr.trim() !== "" && !PLACEHOLDER_MEANING.test(item.primaryMeaningAr);
}

interface Explanation {
  term: string;
  primaryMeaningAr: string;
  nuanceAr?: string | null;
  ipa?: string | null;
  allMeanings?: VocabMeaning[];
  examples?: VocabExample[];
}

/**
 * The word without filler text: a filler meaning becomes "", the rest is dropped. A learner's
 * own meaning can sit next to a filler nuance, so each is judged by itself. The meanings list
 * and the "/throat/" style IPA were made up together with the nuance.
 */
export function withoutPlaceholders<T extends Explanation>(item: T): T {
  const fillerMeaning = PLACEHOLDER_MEANING.test(item.primaryMeaningAr);
  const fillerNuance = PLACEHOLDER_NUANCE.test(item.nuanceAr ?? "");
  if (!fillerMeaning && !fillerNuance) return item;

  const spelledIpa = `/${item.term.trim().toLowerCase()}/`;
  return {
    ...item,
    primaryMeaningAr: fillerMeaning ? "" : item.primaryMeaningAr,
    ...(fillerNuance ? { nuanceAr: null, allMeanings: [] } : {}),
    ...(item.ipa?.toLowerCase() === spelledIpa ? { ipa: null } : {}),
    ...(item.examples
      ? { examples: item.examples.filter((example) => !PLACEHOLDER_EXAMPLE.test(example.meaningAr)) }
      : {}),
  };
}
