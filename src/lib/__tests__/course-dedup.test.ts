import { describe, expect, it } from "vitest";
import { isSameGrammarRule, isSameGrammarTopic, isSameTerm } from "@/lib/courses/dedup";

describe("isSameTerm", () => {
  it("matches inflected forms of the same word or phrase", () => {
    const same: [string, string][] = [
      ["worry about", "worried about"],
      ["worry about", "Worrying about"],
      ["take a risk", "take risks"],
      ["take a risk", "taking a risk"],
      ["carry on", "carried on"],
      ["give up", "giving up"],
      ["stop", "stopped"],
      ["move on", "moving on"],
      ["life experience", "life experiences"],
      ["watch", "watches"],
      ["breathe", "breathing"],
    ];
    for (const [a, b] of same) expect(isSameTerm(a, b), `${a} / ${b}`).toBe(true);
  });

  it("keeps different words apart", () => {
    const different: [string, string][] = [
      ["carry on", "carry out"],
      ["look on the bright side", "look at the bright side of things"],
      ["strict", "strike"],
      ["bus", "business"],
      ["give up", "give in"],
      ["new", "news"],
      ["severe", "sever"],
      ["breathe", "breath"],
      ["focus", "focu"],
    ];
    for (const [a, b] of different) expect(isSameTerm(a, b), `${a} / ${b}`).toBe(false);
  });
});

describe("isSameGrammarTopic", () => {
  it("matches a title of only small words with itself, but never a bare heading", () => {
    expect(isSameGrammarTopic("in / on", " In /  on")).toBe(true);
    expect(isSameGrammarTopic("in / on", "to / for")).toBe(false);
    for (const heading of ["Grammar rules", "Grammar focus", "Unit 3"]) {
      expect(isSameGrammarTopic(heading, heading)).toBe(false);
      const rule = { title: heading, explanationAr: "شرح" };
      expect(isSameGrammarRule(rule, { ...rule })).toBe(true);
      expect(isSameGrammarRule(rule, { ...rule, explanationAr: "شرح تاني" })).toBe(false);
    }
  });

  it("matches the same rule written differently", () => {
    expect(isSameGrammarTopic("First conditional", "The first conditional (real future)")).toBe(true);
    expect(isSameGrammarTopic("Present perfect with just, already, yet", "Present perfect: just / already / yet")).toBe(true);
    expect(isSameGrammarTopic("Modals: must / have to", "must and have to")).toBe(true);
    expect(isSameGrammarTopic("must / have to", "Must and have to")).toBe(true);
    expect(isSameGrammarTopic("Unit 3 grammar: first conditional", "First conditional")).toBe(true);
  });

  it("keeps different rules apart", () => {
    expect(isSameGrammarTopic("First conditional", "Second conditional")).toBe(false);
    expect(isSameGrammarTopic("Present perfect", "Past simple")).toBe(false);
    expect(isSameGrammarTopic("must / have to", "should / ought to")).toBe(false);
    expect(isSameGrammarTopic("Present perfect", "Present perfect continuous")).toBe(false);
    expect(isSameGrammarTopic("Tenses: present perfect", "Present perfect continuous")).toBe(false);
    expect(isSameGrammarTopic("Modals: must", "Modals: should")).toBe(false);
    expect(isSameGrammarTopic("Present perfect: continuous", "Past perfect: continuous")).toBe(false);
  });
});
