import { describe, expect, it } from "vitest";
import {
  containsArabic,
  parseExampleLines,
  parseWordLines,
} from "@/lib/courses/parse";

describe("parseWordLines", () => {
  it("splits common separators into term and meaning", () => {
    expect(
      parseWordLines(
        [
          "commute - يروح الشغل ويرجع",
          "run out of = يخلص منه",
          "deadline: آخر ميعاد",
          "figure out\tيفهم",
        ].join("\n"),
      ),
    ).toEqual([
      { term: "commute", meaning: "يروح الشغل ويرجع" },
      { term: "run out of", meaning: "يخلص منه" },
      { term: "deadline", meaning: "آخر ميعاد" },
      { term: "figure out", meaning: "يفهم" },
    ]);
  });

  it("keeps hyphenated words intact and allows terms without meaning", () => {
    expect(parseWordLines("well-known\nup-to-date - محدّث")).toEqual([
      { term: "well-known" },
      { term: "up-to-date", meaning: "محدّث" },
    ]);
  });

  it("strips bullets, blank lines and duplicates", () => {
    expect(
      parseWordLines("• Commute\n\n1. commute - تاني\n- take off\n2) look up"),
    ).toEqual([{ term: "Commute" }, { term: "take off" }, { term: "look up" }]);
  });
});

describe("parseExampleLines", () => {
  it("returns one example per non-empty line without bullets", () => {
    expect(
      parseExampleLines("- I have lived here for 3 years.\n\n• She has just left."),
    ).toEqual(["I have lived here for 3 years.", "She has just left."]);
  });
});

describe("containsArabic", () => {
  it("detects Arabic script", () => {
    expect(containsArabic("بنستخدمه للمدة")).toBe(true);
    expect(containsArabic("Use it for duration")).toBe(false);
  });
});
