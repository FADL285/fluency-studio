import { describe, expect, it } from "vitest";
import {
  aggregateWeakSoundHit,
  extractRuleBasedSpeakingUpgrades,
  journalSubmitSchema,
  recordWeakSoundPractice,
  speakingSessionReportSchema,
} from "@/lib/speaking/analysis";
import type { WeakSoundRecordDto } from "@/lib/speaking/types";

describe("Speaking analysis (@/lib/speaking/analysis)", () => {
  describe("speakingSessionReportSchema", () => {
    const validReport = {
      summaryAr: "أداؤك النهارده ممتاز يا بطل، بس خد بالك من كام تفصيلة في الزمن والـ th.",
      estimatedBand: 6.5,
      cefrEstimate: "B2",
      corrections: [
        {
          userSentence: "I am agree with you on this point.",
          correctedSentence: "I agree with you on this point.",
          errorType: "grammar",
          explanationAr: "في الإنجليزي بنقول I agree على طول من غير am.",
          severity: "medium",
        },
      ],
      detectedWeakSounds: [
        {
          phonemeOrPattern: "/θ/ (th)",
          label: "Voiceless TH",
          exampleWord: "think",
          tipAr: "طلع طرف لسانك بين سنانك خفيف وانفخ هوا من غير صوت.",
        },
      ],
    };

    it("accepts a valid session report payload", () => {
      const parsed = speakingSessionReportSchema.safeParse(validReport);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.estimatedBand).toBe(6.5);
        expect(parsed.data.cefrEstimate).toBe("B2");
        expect(parsed.data.corrections).toHaveLength(1);
        expect(parsed.data.detectedWeakSounds).toHaveLength(1);
      }
    });

    it("accepts boundary estimatedBand values 0 and 9 and empty arrays", () => {
      expect(
        speakingSessionReportSchema.safeParse({
          ...validReport,
          estimatedBand: 0,
          cefrEstimate: "A1",
          corrections: [],
          detectedWeakSounds: [],
        }).success,
      ).toBe(true);

      expect(
        speakingSessionReportSchema.safeParse({
          ...validReport,
          estimatedBand: 9,
          cefrEstimate: "C2",
          corrections: [],
          detectedWeakSounds: [],
        }).success,
      ).toBe(true);
    });

    it("rejects out-of-range estimatedBand (< 0 or > 9)", () => {
      expect(
        speakingSessionReportSchema.safeParse({
          ...validReport,
          estimatedBand: -0.5,
        }).success,
      ).toBe(false);

      expect(
        speakingSessionReportSchema.safeParse({
          ...validReport,
          estimatedBand: 9.5,
        }).success,
      ).toBe(false);
    });

    it("rejects invalid errorType in corrections", () => {
      expect(
        speakingSessionReportSchema.safeParse({
          ...validReport,
          corrections: [
            {
              ...validReport.corrections[0],
              errorType: "spelling",
            },
          ],
        }).success,
      ).toBe(false);
    });
  });

  describe("aggregateWeakSoundHit & recordWeakSoundPractice", () => {
    const baseRecord: WeakSoundRecordDto = {
      id: "ws-1",
      phonemeOrPattern: "/θ/ (th)",
      label: "Voiceless TH",
      exampleWord: "think",
      tipAr: "حط طرف لسانك بين السنان.",
      errorCount: 2,
      masteryScore: 45,
      drillSentences: ["I think this thing is thorough."],
      lastPracticedAt: null,
    };

    it("appends a new WeakSoundRecordDto with errorCount 1 and masteryScore 45 when pattern is new", () => {
      const updated = aggregateWeakSoundHit([baseRecord], {
        phonemeOrPattern: "/p/ vs /b/",
        label: "Aspirated P",
        exampleWord: "paper",
        tipAr: "انفخ هوا قوي مع الـ P عشان متطلعش B.",
      });

      expect(updated).toHaveLength(2);
      const added = updated.find((r) => r.phonemeOrPattern === "/p/ vs /b/");
      expect(added).toBeDefined();
      expect(added?.errorCount).toBe(1);
      expect(added?.masteryScore).toBe(45);
      expect(added?.exampleWord).toBe("paper");
      expect(added?.lastPracticedAt).toBeNull();
      expect(Array.isArray(added?.drillSentences)).toBe(true);
      expect(typeof added?.id).toBe("string");
      expect(added?.id.length).toBeGreaterThan(0);
    });

    it("matches phonemeOrPattern case-insensitively, increments errorCount, and gently lowers masteryScore (>= 10)", () => {
      const updated = aggregateWeakSoundHit([baseRecord], {
        phonemeOrPattern: "/Θ/ (TH)",
        label: "Voiceless TH",
        exampleWord: "three",
        tipAr: "حط طرف لسانك بين السنان.",
      });

      expect(updated).toHaveLength(1);
      expect(updated[0].errorCount).toBe(3);
      expect(updated[0].masteryScore).toBeLessThan(45);
      expect(updated[0].masteryScore).toBeGreaterThanOrEqual(10);

      const lowRecord: WeakSoundRecordDto = {
        ...baseRecord,
        id: "ws-low",
        masteryScore: 11,
      };
      const clamped = aggregateWeakSoundHit([lowRecord], {
        phonemeOrPattern: "/θ/ (th)",
        label: "Voiceless TH",
        exampleWord: "think",
        tipAr: "حط طرف لسانك بين السنان.",
      });
      expect(clamped[0].errorCount).toBe(3);
      expect(clamped[0].masteryScore).toBeGreaterThanOrEqual(10);
    });

    it("updates lastPracticedAt and increases masteryScore (bounded <= 100) on practice", () => {
      const practiced = recordWeakSoundPractice([baseRecord], "ws-1", 90);

      expect(practiced).toHaveLength(1);
      expect(practiced[0].lastPracticedAt).not.toBeNull();
      expect(Number.isNaN(Date.parse(practiced[0].lastPracticedAt ?? ""))).toBe(false);
      expect(practiced[0].masteryScore).toBeGreaterThan(45);
      expect(practiced[0].masteryScore).toBeLessThanOrEqual(100);

      const nearMax: WeakSoundRecordDto = {
        ...baseRecord,
        id: "ws-max",
        masteryScore: 98,
      };
      const capped = recordWeakSoundPractice([nearMax], "ws-max", 100);
      expect(capped[0].masteryScore).toBeLessThanOrEqual(100);
      expect(capped[0].masteryScore).toBeGreaterThanOrEqual(98);
    });
  });

  describe("journalSubmitSchema", () => {
    it("trims whitespace and accepts valid journal submission with optional fields", () => {
      const parsed = journalSubmitSchema.safeParse({
        entryText: "   Today I explained our backend caching strategy in English.   ",
        promptEn: "What technical challenge did you tackle today?",
        mood: "focused",
      });

      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.entryText).toBe(
          "Today I explained our backend caching strategy in English.",
        );
        expect(parsed.data.promptEn).toBe("What technical challenge did you tackle today?");
        expect(parsed.data.mood).toBe("focused");
      }
    });

    it("accepts minimal valid entryText without promptEn or mood", () => {
      const parsed = journalSubmitSchema.safeParse({
        entryText: "Hello",
      });
      expect(parsed.success).toBe(true);
    });

    it("rejects empty or too-short (< 5 chars after trim) entryText", () => {
      expect(journalSubmitSchema.safeParse({ entryText: "" }).success).toBe(false);
      expect(journalSubmitSchema.safeParse({ entryText: "     " }).success).toBe(false);
      expect(journalSubmitSchema.safeParse({ entryText: "  hi  " }).success).toBe(false);
      expect(journalSubmitSchema.safeParse({ entryText: "abcd" }).success).toBe(false);
    });
  });

  describe("extractRuleBasedSpeakingUpgrades", () => {
    it("detects common Arabic-speaker L1 mistakes and returns natural upgrades with Egyptian Arabic explanations", () => {
      const transcript = [
        "I am agree with you about the roadmap.",
        "Yesterday I go to the office early.",
        "I very like this architecture.",
        "Can you send me more informations before the meeting?",
        "Let's discuss about the deployment timeline.",
      ].join(" ");

      const upgrades = extractRuleBasedSpeakingUpgrades(transcript);
      expect(upgrades.length).toBeGreaterThanOrEqual(5);

      const joinCorrected = upgrades.map((u) => u.correctedSentence.toLowerCase()).join(" | ");
      expect(joinCorrected).toContain("agree");
      expect(joinCorrected).not.toContain("am agree");
      expect(joinCorrected).toContain("went");
      expect(joinCorrected).toContain("really like");
      expect(joinCorrected).toContain("information");
      expect(joinCorrected).not.toContain("informations");
      expect(joinCorrected).not.toContain("discuss about");

      for (const item of upgrades) {
        expect(item.userSentence.trim().length).toBeGreaterThan(0);
        expect(item.correctedSentence.trim().length).toBeGreaterThan(0);
        expect(["grammar", "vocab", "phrasing", "pronunciation"]).toContain(item.errorType);
        expect(["low", "medium", "high"]).toContain(item.severity);
        expect(item.explanationAr).toMatch(/[\u0600-\u06FF]/);
      }
    });

    it("is deterministic and returns an empty array when no known rule-based mistake is present", () => {
      const clean = "I completely agree with your approach, and we went over the details yesterday.";
      expect(extractRuleBasedSpeakingUpgrades(clean)).toEqual([]);

      const sample = "I am agree with you and I very like this architecture.";
      expect(extractRuleBasedSpeakingUpgrades(sample)).toEqual(
        extractRuleBasedSpeakingUpgrades(sample),
      );
    });
  });
});
