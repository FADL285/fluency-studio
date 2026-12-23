import { State } from "ts-fsrs";
import type {
  FsrsCardDto,
  FsrsItemType,
  VocabItemDto,
  VocabType,
} from "@/lib/types/domain";

/**
 * Recall ("sibling") cards for a saved word.
 *
 * Every word starts with one recognition card (`vocab`: English -> meaning).
 * Once the learner has graduated that card to FSRS Review state, the word earns two
 * production cards, each with its own FSRS schedule:
 * - `vocab_reverse`: Egyptian Arabic meaning -> recall the English word.
 * - `vocab_listen`: hear the word -> recall what it is and what it means.
 *
 * They reuse the word's id as `itemId`, so no new table is needed and the
 * `(user, itemType, itemId)` unique index keeps them from being duplicated.
 */
export const VOCAB_SIBLING_TYPES = ["vocab_reverse", "vocab_listen"] as const;
export type VocabSiblingType = (typeof VOCAB_SIBLING_TYPES)[number];

/** Days after graduation before each sibling first shows up (spaced, not same session). */
const SIBLING_FIRST_DUE_DAYS: Record<VocabSiblingType, number> = {
  vocab_reverse: 1,
  vocab_listen: 2,
};

/** Word types whose sound is worth a listening card (a correction is a whole sentence). */
export const LISTENABLE_VOCAB_TYPES = [
  "word",
  "idiom",
  "phrasal_verb",
  "phrase",
  "slang",
] as const satisfies readonly VocabType[];
const LISTENABLE_TYPES: ReadonlySet<VocabType> = new Set<VocabType>(LISTENABLE_VOCAB_TYPES);

/** True for any card whose payload is a vocab item (recognition or recall). */
export function isVocabCardType(itemType: FsrsItemType | string): boolean {
  return itemType === "vocab" || isVocabSiblingType(itemType);
}

export function isVocabSiblingType(
  itemType: FsrsItemType | string,
): itemType is VocabSiblingType {
  return (VOCAB_SIBLING_TYPES as readonly string[]).includes(itemType);
}

/** Maps a sibling card back to the item type it belongs to in courses and lessons. */
export function baseItemType(itemType: FsrsItemType): FsrsItemType {
  return isVocabSiblingType(itemType) ? "vocab" : itemType;
}

/** Sibling kinds a word of this type gets. */
export function siblingTypesFor(vocabType: VocabType): VocabSiblingType[] {
  return LISTENABLE_TYPES.has(vocabType)
    ? ["vocab_reverse", "vocab_listen"]
    : ["vocab_reverse"];
}

/** Whether reviewing this card should (re)check that its word has recall cards. */
export function shouldEnsureSiblings(card: Pick<FsrsCardDto, "itemType" | "state">): boolean {
  return card.itemType === "vocab" && card.state === State.Review;
}

export function siblingFirstDue(type: VocabSiblingType, now: Date): Date {
  return new Date(now.getTime() + SIBLING_FIRST_DUE_DAYS[type] * 86_400_000);
}

/** Builds brand-new sibling cards (FSRS New state) for a graduated word. */
export function buildSiblingCards(
  base: Pick<FsrsCardDto, "userId" | "itemId">,
  vocabType: VocabType,
  now: Date,
  makeId: () => string = () => crypto.randomUUID(),
): FsrsCardDto[] {
  return siblingTypesFor(vocabType).map((itemType) => ({
    id: makeId(),
    userId: base.userId,
    itemType,
    itemId: base.itemId,
    state: State.New,
    due: siblingFirstDue(itemType, now).toISOString(),
    stability: 0,
    difficulty: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    reps: 0,
    lapses: 0,
    lastReview: null,
  }));
}

/**
 * In-memory version used by Local Demo Mode: adds any missing sibling cards
 * for `reviewed` and returns the ones it added.
 */
export function ensureSiblingCardsInMemory(
  cards: FsrsCardDto[],
  vocab: Pick<VocabItemDto, "id" | "type">[],
  reviewed: FsrsCardDto,
  now: Date,
): FsrsCardDto[] {
  if (!shouldEnsureSiblings(reviewed)) return [];
  const item = vocab.find((v) => v.id === reviewed.itemId);
  if (!item) return [];
  const existing = new Set(
    cards
      .filter((c) => c.userId === reviewed.userId && c.itemId === reviewed.itemId)
      .map((c) => c.itemType),
  );
  const added = buildSiblingCards(reviewed, item.type, now).filter(
    (card) => !existing.has(card.itemType),
  );
  cards.push(...added);
  return added;
}
