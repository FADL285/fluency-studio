import { describe, expect, it } from "vitest";
import { createInitialFsrsCard, reviewFsrsCard } from "@/lib/fsrs/scheduler";
import {
  baseItemType,
  buildSiblingCards,
  ensureSiblingCardsInMemory,
  isVocabCardType,
  shouldEnsureSiblings,
  siblingTypesFor,
} from "@/lib/fsrs/siblings";
import {
  letterHint,
  maskTermInSentence,
} from "@/features/flashcards/recall-card-front";
import { computeProgress } from "@/features/courses/store";
import type { FsrsCardDto } from "@/lib/types/domain";

const now = new Date("2026-12-19T10:00:00.000Z");

function reviewCard(overrides: Partial<FsrsCardDto> = {}): FsrsCardDto {
  return {
    id: "card-1",
    userId: "user-1",
    itemType: "vocab",
    itemId: "word-1",
    state: 2,
    due: now.toISOString(),
    stability: 3,
    difficulty: 5,
    elapsedDays: 0,
    scheduledDays: 3,
    reps: 3,
    lapses: 0,
    lastReview: now.toISOString(),
    ...overrides,
  };
}

describe("recall sibling cards", () => {
  it("treats reverse and listening cards as vocab cards that belong to the word", () => {
    expect(isVocabCardType("vocab")).toBe(true);
    expect(isVocabCardType("vocab_reverse")).toBe(true);
    expect(isVocabCardType("vocab_listen")).toBe(true);
    expect(isVocabCardType("grammar")).toBe(false);
    expect(baseItemType("vocab_listen")).toBe("vocab");
    expect(baseItemType("grammar")).toBe("grammar");
  });

  it("only spawns siblings once the recognition card has graduated to Review", async () => {
    expect(shouldEnsureSiblings(reviewCard())).toBe(true);
    expect(shouldEnsureSiblings(reviewCard({ state: 1 }))).toBe(false);
    expect(shouldEnsureSiblings(reviewCard({ itemType: "vocab_reverse" }))).toBe(false);
    expect(shouldEnsureSiblings(reviewCard({ itemType: "grammar" }))).toBe(false);

    // A brand-new card rated Good once is still learning, not graduated.
    const fresh = await createInitialFsrsCard({
      id: "c",
      userId: "u",
      itemType: "vocab",
      itemId: "w",
      now,
    });
    const { nextCard } = await reviewFsrsCard(fresh, "good", now);
    expect(shouldEnsureSiblings(nextCard)).toBe(false);
  });

  it("gives corrections a reverse card but no listening card", () => {
    expect(siblingTypesFor("word")).toEqual(["vocab_reverse", "vocab_listen"]);
    expect(siblingTypesFor("phrasal_verb")).toEqual(["vocab_reverse", "vocab_listen"]);
    expect(siblingTypesFor("correction")).toEqual(["vocab_reverse"]);
  });

  it("builds New cards spaced a day apart, never due in the same session", () => {
    const [reverse, listen] = buildSiblingCards(reviewCard(), "word", now);
    expect(reverse).toMatchObject({ itemType: "vocab_reverse", itemId: "word-1", state: 0, reps: 0 });
    expect(listen).toMatchObject({ itemType: "vocab_listen", itemId: "word-1", state: 0 });
    expect(new Date(reverse.due).getTime() - now.getTime()).toBe(86_400_000);
    expect(new Date(listen.due).getTime() - now.getTime()).toBe(2 * 86_400_000);
  });

  it("adds missing siblings once and is idempotent on later reviews", () => {
    const base = reviewCard();
    const cards: FsrsCardDto[] = [base];
    const vocab = [{ id: "word-1", type: "word" as const }];

    expect(ensureSiblingCardsInMemory(cards, vocab, base, now)).toHaveLength(2);
    expect(cards.map((c) => c.itemType).sort()).toEqual([
      "vocab",
      "vocab_listen",
      "vocab_reverse",
    ]);
    expect(ensureSiblingCardsInMemory(cards, vocab, base, now)).toHaveLength(0);
    expect(cards).toHaveLength(3);
  });

  it("does nothing for a word that no longer exists", () => {
    const cards: FsrsCardDto[] = [reviewCard()];
    expect(ensureSiblingCardsInMemory(cards, [], cards[0], now)).toHaveLength(0);
  });
});

describe("recall card prompts", () => {
  it("blanks the term and its simple inflections in a context sentence", () => {
    expect(
      maskTermInSentence("We need to reconcile the two reports before Friday.", "reconcile"),
    ).toBe("We need to _____ the two reports before Friday.");
    expect(maskTermInSentence("She keeps procrastinating.", "procrastinate")).toBe(
      "She keeps _____.",
    );
    expect(maskTermInSentence("They reconciled the accounts.", "reconcile")).toBe(
      "They _____ the accounts.",
    );
    expect(maskTermInSentence("He procrastinates a lot.", "procrastinate")).toBe(
      "He _____ a lot.",
    );
    expect(maskTermInSentence("Let's touch base tomorrow.", "touch base")).toBe(
      "Let's _____ tomorrow.",
    );
  });

  it("never blanks a different word that merely starts with the term", () => {
    expect(maskTermInSentence("Show me your card.", "car")).toBeNull();
    expect(maskTermInSentence("The band played.", "ban")).toBeNull();
    expect(maskTermInSentence("Two cars passed.", "car")).toBe("Two _____ passed.");
    expect(maskTermInSentence("He hates that hat.", "hat")).toBe("He hates that _____.");
    expect(maskTermInSentence("We fixed both boxes.", "box")).toBe("We fixed both _____.");
    expect(maskTermInSentence("She carried the bags.", "carry")).toBe("She _____ the bags.");
    expect(maskTermInSentence("We worked late.", "work")).toBe("We _____ late.");
    expect(maskTermInSentence("She stared at the star.", "star")).toBe("She stared at the _____.");
    expect(maskTermInSentence("He starred in it.", "star")).toBe("He _____ in it.");
    expect(maskTermInSentence("They visited Cairo.", "visit")).toBe("They _____ Cairo.");
    expect(maskTermInSentence("Show me your card.", "car")).toBeNull();
  });

  it("returns null instead of leaking the answer when the term is missing", () => {
    expect(maskTermInSentence("Nothing to see here.", "reconcile")).toBeNull();
  });

  it("shows the first letter of each word and blanks the rest", () => {
    expect(letterHint("reconcile")).toBe("r _ _ _ _ _ _ _ _");
    expect(letterHint("touch base")).toBe("t _ _ _ _   b _ _ _");
  });
});

describe("lesson progress with recall cards", () => {
  it("counts a word as due when only its recall card is due, without double-counting", () => {
    const later = new Date(now.getTime() + 5 * 86_400_000).toISOString();
    const earlier = new Date(now.getTime() - 60_000).toISOString();
    const cards = new Map([
      ["vocab:word-1", { due: later, scheduledDays: 5, state: 2 }],
      ["vocab_reverse:word-1", { due: earlier, scheduledDays: 0, state: 0 }],
      ["vocab_listen:word-1", { due: earlier, scheduledDays: 0, state: 0 }],
    ]);
    const counts = computeProgress([{ itemType: "vocab", itemId: "word-1" }], cards, now);
    expect(counts).toMatchObject({ wordCount: 1, dueCount: 1 });
  });
});
