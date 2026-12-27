import { describe, expect, it } from "vitest";
import { buildLessonQuiz, isNearMiss, isRightAnswer } from "@/lib/courses/quiz";
import type { GrammarNoteDto, VocabItemDto } from "@/lib/types/domain";

const word = (term: string, over: Partial<VocabItemDto> = {}) =>
  ({
    id: term, term, type: "word", primaryMeaningAr: `معنى ${term}`, examples: [], lookupStruggleCount: 0,
    sourceContexts: [{ sentence: `We ${term} it every day.` }],
    ...over,
  }) as VocabItemDto;
const rule = (title: string, ...sentences: string[]) =>
  ({ id: title, title, examples: sentences.map((sentenceEn) => ({ sentenceEn, meaningAr: `معنى ${sentenceEn.length}` })) }) as unknown as GrammarNoteDto;

/** The same "random" numbers each run. */
function seeded(seed: number) {
  let value = seed;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}
const terms = ["postpone", "deliver", "review", "approve", "reject", "measure", "assign", "estimate", "merge", "deploy"];

describe("buildLessonQuiz", () => {
  it("asks eight questions, mixing the ways of asking, and none twice", () => {
    for (let seed = 1; seed <= 25; seed += 1) {
      const quiz = buildLessonQuiz(
        {
          words: terms.map((term) => word(term)),
          grammar: [rule("Should and shouldn't", "You should rest."), rule("First conditional", "If it rains, we'll stay at home.")],
        },
        seeded(seed),
      );
      expect(quiz).toHaveLength(8);
      expect(new Set(quiz.map(({ item }) => item.itemId)).size).toBe(8);
      expect(new Set(quiz.map(({ kind }) => kind))).toEqual(new Set(["choose", "type", "order"]));
      for (const question of quiz) {
        if (question.kind === "choose") {
          expect(question.options).toContain(question.answer);
          expect(new Set(question.options).size).toBe(question.options.length);
        }
        if (question.kind === "order") expect(question.tiles.join(" ")).not.toBe("If it rains, we'll stay at home");
        // The answer must not be readable from the question.
        if (question.kind !== "order" && question.prompt) expect(question.prompt).not.toContain(question.answer);
      }
    }
  });

  it("asks about words the learner looked up again before the others", () => {
    const words = [...terms.map((term) => word(term)), word("stubborn", { lookupStruggleCount: 2 })];
    for (let seed = 1; seed <= 10; seed += 1) {
      const asked = buildLessonQuiz({ words, grammar: [] }, seeded(seed)).map(({ answer }) => answer);
      expect(asked).toContain("stubborn");
    }
  });

  it("never offers a second word with the same meaning", () => {
    const words = [...terms.slice(0, 3).map((term) => word(term)), word("delay", { primaryMeaningAr: "معنى postpone" })];
    for (let seed = 1; seed <= 20; seed += 1) {
      for (const question of buildLessonQuiz({ words, grammar: [] }, seeded(seed))) {
        if (question.kind === "choose" && question.answer === "postpone") expect(question.options).not.toContain("delay");
      }
    }
  });

  it("leaves a word out of a rule's sentence only when one choice can be right", () => {
    const words = terms.slice(0, 3).map((term) => word(term));
    const untranslated = (title: string, sentenceEn: string) =>
      ({ id: title, title, examples: [{ sentenceEn, meaningAr: "" }] }) as unknown as GrammarNoteDto;
    const ask = (note: GrammarNoteDto) =>
      buildLessonQuiz({ words, grammar: [note] }).find(({ item }) => item.itemType === "grammar");
    expect(ask(untranslated("Should and shouldn't", "You should rest at home."))).toMatchObject({ kind: "order" });
    expect(ask(untranslated("Do and don't", "I do like it."))).toMatchObject({ kind: "order" });
    expect(ask(untranslated("Since and for", "I lived here for years."))).toMatchObject({ kind: "choose", answer: "for" });
    // The meaning says which of the two is right.
    expect(ask(rule("Should and shouldn't", "You should rest at home."))).toMatchObject({ kind: "choose", meaningAr: "معنى 24" });
  });

  it("makes no quiz without three questions, and skips words without a meaning", () => {
    const words = [word("a1"), word("a2"), word("a3", { primaryMeaningAr: "" })];
    expect(buildLessonQuiz({ words, grammar: [rule("Tag questions", "Nice, isn't it?")] })).toEqual([]);
  });
});

describe("checking a written answer", () => {
  it.each([
    ["Trade off", "trade-off"],
    ["to burn out", "burn out"],
    ["burn out", "to burn out"],
    ["don’t mention it", "Don't mention it."],
    ["a deadline", "deadline"],
  ])("accepts %s for %s", (given, answer) => expect(isRightAnswer(given, answer)).toBe(true));

  it.each([
    ["burn in", "burn out"],
    ["", "deadline"],
    ["the", "a"],
  ])("does not accept %s for %s", (given, answer) => expect(isRightAnswer(given, answer)).toBe(false));

  it.each([
    ["comute", "commute", true],
    ["commutte", "commute", true],
    ["comumte", "commute", true],
    ["cammute", "commute", true],
    ["compute it", "commute", false],
    ["commute", "commute", false],
    ["on", "in", false],
  ])("%s for %s is a slip: %s", (given, answer, isSlip) => expect(isNearMiss(given, answer)).toBe(isSlip));
});
