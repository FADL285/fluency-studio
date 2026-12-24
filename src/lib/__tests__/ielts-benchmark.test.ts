import { describe, expect, it } from "vitest";
import {
  calculateIeltsOverallBand,
  mapEfSetScore,
  rankWeaknessInsights,
} from "@/lib/ielts/scoring";
import type { WeaknessInsightDto } from "@/lib/ielts/types";

describe("IELTS & EF SET scoring (@/lib/ielts/scoring)", () => {
  describe("mapEfSetScore", () => {
    it("maps Pre-A1 boundary scores (0 and 20) with IELTS equivalent < 4.0", () => {
      for (const score of [0, 20]) {
        const res = mapEfSetScore(score);
        expect(res.score100).toBe(score);
        expect(res.cefrLevel).toBe("Pre-A1");
        expect(res.ieltsBandEquiv).toBeLessThan(4.0);
        expect(res.ieltsBandEquiv).toBeGreaterThanOrEqual(0);
        expect(res.description.trim().length).toBeGreaterThan(0);
      }
    });

    it("maps A1 boundary scores (21 and 30) with IELTS equivalent in 1.0–1.5", () => {
      for (const score of [21, 30]) {
        const res = mapEfSetScore(score);
        expect(res.score100).toBe(score);
        expect(res.cefrLevel).toBe("A1");
        expect(res.ieltsBandEquiv).toBeGreaterThanOrEqual(1.0);
        expect(res.ieltsBandEquiv).toBeLessThanOrEqual(1.5);
      }
    });

    it("maps A2 boundary scores (31 and 40) with IELTS equivalent in 2.0–2.5", () => {
      for (const score of [31, 40]) {
        const res = mapEfSetScore(score);
        expect(res.score100).toBe(score);
        expect(res.cefrLevel).toBe("A2");
        expect(res.ieltsBandEquiv).toBeGreaterThanOrEqual(2.0);
        expect(res.ieltsBandEquiv).toBeLessThanOrEqual(2.5);
      }
    });

    it("maps B1 boundary scores (41 and 50) with IELTS equivalent between 4.0 and 5.0", () => {
      for (const score of [41, 50]) {
        const res = mapEfSetScore(score);
        expect(res.score100).toBe(score);
        expect(res.cefrLevel).toBe("B1");
        expect(res.ieltsBandEquiv).toBeGreaterThanOrEqual(4.0);
        expect(res.ieltsBandEquiv).toBeLessThanOrEqual(5.0);
      }
    });

    it("maps B2 boundary scores (51 and 60) with IELTS equivalent between 5.5 and 6.5", () => {
      for (const score of [51, 60]) {
        const res = mapEfSetScore(score);
        expect(res.score100).toBe(score);
        expect(res.cefrLevel).toBe("B2");
        expect(res.ieltsBandEquiv).toBeGreaterThanOrEqual(5.5);
        expect(res.ieltsBandEquiv).toBeLessThanOrEqual(6.5);
      }
    });

    it("maps C1 boundary scores (61 and 70) with IELTS equivalent between 7.0 and 8.0", () => {
      for (const score of [61, 70]) {
        const res = mapEfSetScore(score);
        expect(res.score100).toBe(score);
        expect(res.cefrLevel).toBe("C1");
        expect(res.ieltsBandEquiv).toBeGreaterThanOrEqual(7.0);
        expect(res.ieltsBandEquiv).toBeLessThanOrEqual(8.0);
      }
    });

    it("maps C2 boundary scores (71 and 100) with IELTS equivalent between 8.0 and 9.0", () => {
      for (const score of [71, 100]) {
        const res = mapEfSetScore(score);
        expect(res.score100).toBe(score);
        expect(res.cefrLevel).toBe("C2");
        expect(res.ieltsBandEquiv).toBeGreaterThanOrEqual(8.0);
        expect(res.ieltsBandEquiv).toBeLessThanOrEqual(9.0);
      }
    });

    it("clamps out-of-range inputs (-5 -> 0, 120 -> 100)", () => {
      const low = mapEfSetScore(-5);
      expect(low.score100).toBe(0);
      expect(low.cefrLevel).toBe("Pre-A1");

      const high = mapEfSetScore(120);
      expect(high.score100).toBe(100);
      expect(high.cefrLevel).toBe("C2");
    });
  });

  describe("calculateIeltsOverallBand", () => {
    it("applies official IELTS nearest-0.5 rounding rules", () => {
      expect(
        calculateIeltsOverallBand({
          taskResponse: 6,
          coherenceCohesion: 6,
          lexicalResource: 6,
          grammaticalRangeAccuracy: 6,
        }),
      ).toBe(6.0);

      // avg 6.125 -> rounds down below .25
      expect(
        calculateIeltsOverallBand({
          taskResponse: 6,
          coherenceCohesion: 6,
          lexicalResource: 6,
          grammaticalRangeAccuracy: 6.5,
        }),
      ).toBe(6.0);

      // avg 6.25 -> .25 rounds UP to .5
      expect(
        calculateIeltsOverallBand({
          taskResponse: 6.5,
          coherenceCohesion: 6.5,
          lexicalResource: 6,
          grammaticalRangeAccuracy: 6,
        }),
      ).toBe(6.5);

      // avg 6.625 -> rounds down below .75
      expect(
        calculateIeltsOverallBand({
          taskResponse: 6.5,
          coherenceCohesion: 6.5,
          lexicalResource: 6.5,
          grammaticalRangeAccuracy: 7,
        }),
      ).toBe(6.5);

      // avg 6.75 -> .75 rounds UP to next whole band
      expect(
        calculateIeltsOverallBand({
          taskResponse: 6.5,
          coherenceCohesion: 7,
          lexicalResource: 7,
          grammaticalRangeAccuracy: 6.5,
        }),
      ).toBe(7.0);

      // avg 7.875 -> rounds UP to 8.0
      expect(
        calculateIeltsOverallBand({
          taskResponse: 8,
          coherenceCohesion: 8,
          lexicalResource: 8,
          grammaticalRangeAccuracy: 7.5,
        }),
      ).toBe(8.0);
    });
  });

  describe("rankWeaknessInsights", () => {
    const validCategories: ReadonlyArray<WeaknessInsightDto["category"]> = [
      "grammar",
      "pronunciation",
      "ielts",
      "vocab",
    ];

    it("returns non-empty WeaknessInsightDto[] sorted descending by priorityScore with valid Arabic summaries", () => {
      const insights = rankWeaknessInsights({
        struggleVocabCount: 14,
        vocabLookupCount: 14,
        forgottenWordCount: 9,
        topWeakSoundErrors: [
          {
            phonemeOrPattern: "/θ/ (th)",
            label: "Voiceless TH",
            errorCount: 11,
            exampleWord: "think",
          },
          {
            phonemeOrPattern: "/p/ vs /b/",
            label: "Bilabial P/B",
            errorCount: 6,
            exampleWord: "paper",
          },
        ],
        lowestIeltsCriterion: "grammaticalRangeAccuracy",
        lowestIeltsBand: 5.5,
      });

      expect(insights.length).toBeGreaterThan(0);

      for (let i = 1; i < insights.length; i++) {
        expect(insights[i - 1].priorityScore).toBeGreaterThanOrEqual(
          insights[i].priorityScore,
        );
      }

      for (const insight of insights) {
        expect(insight.id.trim().length).toBeGreaterThan(0);
        expect(validCategories).toContain(insight.category);
        expect(insight.title.trim().length).toBeGreaterThan(0);
        expect(insight.summaryAr.trim().length).toBeGreaterThan(0);
        expect(insight.summaryAr).toMatch(/[\u0600-\u06FF]/);
        expect(typeof insight.priorityScore).toBe("number");
        expect(insight.priorityScore).toBeGreaterThanOrEqual(0);
        expect(Array.isArray(insight.exampleMistakes)).toBe(true);
        expect(insight.recommendedAction.trim().length).toBeGreaterThan(0);
        expect(insight.route.startsWith("/")).toBe(true);
      }
    });

    it("does not report pronunciation mistakes when every sound is still untried", () => {
      const sounds = [
        { phonemeOrPattern: "/p/ vs /b/", label: "Aspirated P", errorCount: 0, exampleWord: "paper" },
      ];
      const pronunciation = rankWeaknessInsights({
        struggleVocabCount: 0,
        vocabLookupCount: 0,
        forgottenWordCount: 0,
        topWeakSoundErrors: sounds,
        lowestIeltsCriterion: "taskResponse",
        lowestIeltsBand: 6,
      }).find((insight) => insight.category === "pronunciation");
      expect(pronunciation?.summaryAr).not.toContain("لاحظنا");
      expect(pronunciation?.title).not.toContain("Aspirated P");
      expect(pronunciation?.exampleMistakes.join()).not.toContain("0x");
    });

    it("prioritizes dominant weakness signals higher in priorityScore", () => {
      const pronunciationHeavy = rankWeaknessInsights({
        struggleVocabCount: 1,
        vocabLookupCount: 1,
        forgottenWordCount: 0,
        topWeakSoundErrors: [
          {
            phonemeOrPattern: "/θ/ (th)",
            label: "Voiceless TH",
            errorCount: 25,
            exampleWord: "think",
          },
        ],
        lowestIeltsCriterion: "coherenceCohesion",
        lowestIeltsBand: 7.5,
      });

      expect(pronunciationHeavy.length).toBeGreaterThan(0);
      expect(pronunciationHeavy[0].category).toBe("pronunciation");
    });
  });
});
