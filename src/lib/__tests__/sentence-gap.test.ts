import { describe, expect, it } from "vitest";
import { gapForRule } from "@/lib/grammar/sentence-gap";

describe("a rule's example as a sentence to complete", () => {
  it.each([
    ["Should and shouldn't (Advice)", "You shouldn’t skip breakfast.", "You _____ skip breakfast.", "shouldn’t"],
    ["Present perfect: have/has + past participle", "She has just left.", "She _____ just left.", "has"],
    ["For and since", "I have lived here since 2019.", "I have lived here _____ 2019.", "since"],
    ["In, on or at", "Let's meet at noon.", "Let's meet _____ noon.", "at"],
    ["A, an, and the", "The sun is hot.", "_____ sun is hot.", "The"],
    ["Must vs should", "You must stop.", "You _____ stop.", "must"],
  ])("%s", (title, sentence, prompt, answer) => {
    expect(gapForRule(title, sentence)).toMatchObject({ prompt, answer });
  });

  it("offers the words the title lists", () => {
    expect(gapForRule("In, on or at", "Let's meet at noon.")?.choices).toEqual(["in", "on", "at"]);
  });

  it.each([
    ["First conditional", "If it rains, we will stay."],
    ["Used to", "I used to smoke."],
    ["Present simple and present continuous", "She is opening a present."],
    ["Must and have to", "You must stop."],
    ["Have/has", "He has said that they have left."],
  ])("makes none when the title or the sentence doesn't settle the word: %s", (title, sentence) => {
    expect(gapForRule(title, sentence)).toBeNull();
  });
});
