import { describe, expect, it } from "vitest";
import { isSameGrammarTopic, looseTermKey } from "@/lib/courses/dedup";

describe("looseTermKey", () => {
  it("matches inflected forms of the same word or phrase", () => {
    const same: [string, string][] = [
      ["worry about", "worried about"],
      ["worry about", "Worrying about"],
      ["take a risk", "take risks"],
      ["carry on", "carried on"],
      ["give up", "giving up"],
      ["stop", "stopped"],
      ["move on", "moving on"],
      ["life experience", "life experiences"],
      ["watch", "watches"],
    ];
    for (const [a, b] of same) expect(looseTermKey(a), `${a} / ${b}`).toBe(looseTermKey(b));
  });

  it("keeps different words apart", () => {
    const different: [string, string][] = [
      ["carry on", "carry out"],
      ["look on the bright side", "look at the bright side of things"],
      ["strict", "strike"],
      ["bus", "business"],
      ["give up", "give in"],
    ];
    for (const [a, b] of different) expect(looseTermKey(a), `${a} / ${b}`).not.toBe(looseTermKey(b));
  });
});

describe("isSameGrammarTopic", () => {
  it("matches the same rule written differently", () => {
    expect(isSameGrammarTopic("First conditional", "The first conditional (real future)")).toBe(true);
    expect(isSameGrammarTopic("Present perfect with just, already, yet", "Present perfect: just / already / yet")).toBe(true);
    expect(isSameGrammarTopic("Modals: must / have to", "must and have to")).toBe(true);
  });

  it("keeps different rules apart", () => {
    expect(isSameGrammarTopic("First conditional", "Second conditional")).toBe(false);
    expect(isSameGrammarTopic("Present perfect", "Past simple")).toBe(false);
    expect(isSameGrammarTopic("must / have to", "should / ought to")).toBe(false);
  });
});
