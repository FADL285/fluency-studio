import type { VocabItemDto } from "@/lib/types/domain";

/** Text the app writes when the AI was unavailable while saving: not a real meaning. */
const PLACEHOLDER_TEXT = /GEMINI_API_KEY|تعبير إنجليزي مهم في السياق ده|تعبير محفوظ (من السياق|للمراجعة):/;

/** Whether a saved word holds a real meaning, not text written while the AI was down. */
export function hasSavedMeaning(item: Pick<VocabItemDto, "primaryMeaningAr" | "nuanceAr">): boolean {
  return (
    item.primaryMeaningAr.trim() !== "" &&
    !PLACEHOLDER_TEXT.test(`${item.primaryMeaningAr} ${item.nuanceAr ?? ""}`)
  );
}
