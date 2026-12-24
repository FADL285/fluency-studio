import { isVocabCardType } from "@/lib/fsrs/siblings";

/**
 * The words a learner struggles with: looked up again after saving, or forgotten in a
 * review. Hardest first. A logged mistake (`correction`) is saved like a word but is not
 * one, and a card that is only due says nothing about how hard its word is.
 */
export function findStrugglingWords<
  Word extends { id: string; type: string; lookupStruggleCount: number },
>(
  words: Word[],
  cards: { itemId: string; itemType: string; lapses: number }[],
): (Word & { lapses: number })[] {
  const lapses = new Map<string, number>();
  for (const card of cards) {
    if (!isVocabCardType(card.itemType)) continue;
    lapses.set(card.itemId, (lapses.get(card.itemId) ?? 0) + card.lapses);
  }
  return words
    .filter((word) => word.type !== "correction")
    .map((word) => ({ ...word, lapses: lapses.get(word.id) ?? 0 }))
    .filter((word) => word.lookupStruggleCount + word.lapses > 0)
    .sort((a, b) => b.lookupStruggleCount + b.lapses - (a.lookupStruggleCount + a.lapses));
}
