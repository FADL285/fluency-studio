import { NEW_CARD_STATE } from "@/lib/fsrs/daily-limit";
import { isVocabSiblingType } from "@/lib/fsrs/siblings";
import type { FsrsCardDto } from "@/lib/types/domain";

/**
 * Whether the learner must be taught this card before the first question about it: a word or
 * rule never rated. Recall cards are new too, but their word was learned already.
 */
export function needsTeaching(card: Pick<FsrsCardDto, "itemType" | "state">): boolean {
  return card.state === NEW_CARD_STATE && !isVocabSiblingType(card.itemType);
}
