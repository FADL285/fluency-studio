import { describe, expect, it } from "vitest";
import { inferVocabType, refineVocabType } from "@/lib/utils";

const as = (...parts: string[]) => parts.map((partOfSpeech) => ({ partOfSpeech }));

describe("inferVocabType", () => {
  it.each([
    ["ballpark figure", as("idiom", "noun"), "idiom"],
    ["bite the bullet", as("idiom"), "idiom"],
    ["low-hanging fruit", as("idiom"), "idiom"],
    ["scope creep", as("noun"), "phrase"],
    ["deep dive", as("noun"), "phrase"],
    ["circle back", as("phrasal verb"), "phrasal_verb"],
    ["take something offline", as("phrasal verb"), "phrasal_verb"],
    ["circle back", as("verb"), "phrasal_verb"],
    ["not catch (something)", as("verb"), "phrase"],
    ["by and by", as("adverb"), "phrase"],
    ["aisle", as("noun"), "word"],
  ])("types %s by its first meaning", (term, meanings, type) => {
    expect(inferVocabType(term, meanings)).toBe(type);
  });

  it.each([
    ["figure out", "phrasal_verb"],
    ["look forward to", "phrasal_verb"],
    ["scope creep", "phrase"],
    ["bite the bullet", "phrase"],
    ["look on the bright side", "phrase"],
    ["swamped", "word"],
  ])("without meanings, guesses %s from its words", (term, type) => {
    expect(inferVocabType(term)).toBe(type);
  });
});

describe("refineVocabType", () => {
  it("replaces a guess but keeps a type that was set on purpose", () => {
    expect(refineVocabType({ term: "bite the bullet", type: "phrase" }, as("idiom"))).toBe("idiom");
    expect(refineVocabType({ term: "bite the bullet", type: "slang" }, as("idiom"))).toBe("slang");
  });
});
