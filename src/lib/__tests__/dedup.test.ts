import { describe, expect, it } from "vitest";
import { mergeOrCreateVocabItem, normalizeLemma } from "@/lib/fsrs/dedup";
import type { VocabItemDto } from "@/lib/types/domain";

describe("Vocabulary deduplication & normalization (@/lib/fsrs/dedup)", () => {
  const fixedNow = new Date("2026-05-01T12:00:00.000Z");

  const makeExistingItem = (overrides: Partial<VocabItemDto> = {}): VocabItemDto => ({
    id: "vocab-1",
    userId: "user-1",
    term: "figure out",
    normalizedLemma: "figure out",
    type: "phrasal_verb",
    register: "work_safe",
    region: "Both",
    ipa: "/ˈfɪɡjər aʊt/",
    primaryMeaningAr: "يفهم أو يلاقي حل",
    allMeanings: [],
    nuanceAr: null,
    mnemonicAr: null,
    examples: [],
    cefrLevel: "B2",
    tags: ["phrasal-verb"],
    sourceType: "gemini_app",
    sourceUrl: null,
    sourceContexts: [
      {
        sentence: "We need to figure out why the build failed.",
        sourceType: "gemini_app",
        capturedAt: "2026-04-30T09:00:00.000Z",
      },
    ],
    lookupStruggleCount: 0,
    createdAt: "2026-04-30T09:00:00.000Z",
    updatedAt: "2026-04-30T09:00:00.000Z",
    ...overrides,
  });

  describe("normalizeLemma", () => {
    it("collapses whitespace, lowercases, and strips trailing/surrounding punctuation", () => {
      expect(normalizeLemma("  Figure   Out!! ")).toBe("figure out");
      expect(normalizeLemma("Running.")).toBe("running");
      expect(normalizeLemma("WANNAS")).toBe("wannas");
      expect(normalizeLemma("  Cut-to-the-Chase? ")).toBe("cut-to-the-chase");
      expect(normalizeLemma("  swamped, ")).toBe("swamped");
    });
  });

  describe("mergeOrCreateVocabItem", () => {
    it("replaces text saved while the AI was unavailable with a later real explanation", async () => {
      const existing = makeExistingItem({
        primaryMeaningAr: 'تعبير إنجليزي مهم في السياق ده ("figure out")',
        nuanceAr: "خلصت طلبات الـ AI بتاعة النهارده، فده شرح مبدئي. جرّب تاني بعد نص الليل بتوقيت القاهرة، ولو حفظته دلوقتي هيتحدّث بالشرح الكامل لما تحفظه تاني.",
        allMeanings: [{ partOfSpeech: "phrasal verb", meaningAr: "حشو", nuanceAr: "", exampleEn: "x" }],
        examples: [{ sentenceEn: "I can't figure out this bug.", meaningAr: "مش عارف أحل البج ده.", contextTag: "tech" }],
      });
      const realMeanings = [{ partOfSpeech: "phrasal verb", meaningAr: "يفهم", nuanceAr: "", exampleEn: "I figured it out." }];
      const result = await mergeOrCreateVocabItem({
        existingItems: [existing],
        userId: "user-1",
        now: fixedNow,
        incoming: {
          term: "figure out",
          primaryMeaningAr: "يفهم أو يحل مشكلة",
          nuanceAr: "بتتقال كتير في الشغل لما توصل لسبب مشكلة.",
          allMeanings: realMeanings,
          examples: [
            { sentenceEn: "I can't figure out this bug.", meaningAr: "تكرار", contextTag: "tech" },
            { sentenceEn: "We figured it out together.", meaningAr: "فهمناها سوا.", contextTag: "everyday" },
            { sentenceEn: " we figured it out together. ", meaningAr: "تكرار جوه نفس الرد", contextTag: "everyday" },
          ],
          sourceType: "manual",
        },
      });
      expect(result.status).toBe("deduplicated");
      expect(result.item).toMatchObject({
        primaryMeaningAr: "يفهم أو يحل مشكلة",
        nuanceAr: "بتتقال كتير في الشغل لما توصل لسبب مشكلة.",
        allMeanings: realMeanings,
      });
      // The learner's saved example stays; a new sentence is added once.
      expect(result.item.examples.map((e) => e.meaningAr)).toEqual(["مش عارف أحل البج ده.", "فهمناها سوا."]);
    });

    it("never replaces a real saved meaning, by a placeholder or by another meaning", async () => {
      const existing = makeExistingItem({ nuanceAr: "الفرق بينها وبين understand." });
      for (const incoming of [
        { primaryMeaningAr: 'تعبير إنجليزي مهم في السياق ده ("figure out")', nuanceAr: "ضيف GEMINI_API_KEY لو حابب تحليل AI مباشر لأي كلمة جديدة، أو احفظه في خزنتك لمراجعته بالـ FSRS." },
        { primaryMeaningAr: "معنى تاني", nuanceAr: "شرح تاني" },
      ]) {
        const result = await mergeOrCreateVocabItem({
          existingItems: [existing],
          userId: "user-1",
          now: fixedNow,
          incoming: { term: "figure out", sourceType: "manual", ...incoming },
        });
        expect(result.item.primaryMeaningAr).toBe("يفهم أو يلاقي حل");
        expect(result.item.nuanceAr).toBe("الفرق بينها وبين understand.");
        // Nothing to write back over a newer explanation.
        expect(result.filled).toEqual({});
      }
    });

    it.each([
      ["replaces a type equal to the guess from the term", "phrase", "idiom", "idiom"],
      ["keeps a type that differs from the guess", "slang", "idiom", "slang"],
      ["keeps the word type when a logged mistake matches it", "phrase", "correction", "phrase"],
    ] as const)("%s", async (_name, saved, named, expected) => {
      const term = "break the ice";
      const result = await mergeOrCreateVocabItem({
        existingItems: [makeExistingItem({ term, normalizedLemma: term, type: saved })],
        userId: "user-1",
        now: fixedNow,
        incoming: { term, type: named, sourceType: "curriculum", primaryMeaningAr: "يكسر حاجز الكسوف", nuanceAr: "لما تبدأ الكلام." },
      });
      expect(result.filled.type).toBe(expected);
    });

    it("does not write back the saved level when it fills a meaning without one", async () => {
      const result = await mergeOrCreateVocabItem({
        existingItems: [
          { ...makeExistingItem(), term: "throat", normalizedLemma: "throat", primaryMeaningAr: "", cefrLevel: "B2" },
        ],
        userId: "user-1",
        now: fixedNow,
        incoming: { term: "throat", sourceType: "manual", primaryMeaningAr: "الزور" },
      });
      expect(result.filled.primaryMeaningAr).toBe("الزور");
      expect(result.filled).not.toHaveProperty("cefrLevel");
      expect(result.item.cefrLevel).toBe("B2");
    });

    it("creates a new vocab item when normalizedLemma does not exist in existingItems", async () => {
      const existingItems = [makeExistingItem()];

      const result = await mergeOrCreateVocabItem({
        existingItems,
        incoming: {
          term: "  Play it by Ear! ",
          type: "idiom",
          primaryMeaningAr: "نمشيها بالبركة / نتصرف حسب الظروف",
          sourceType: "gemini_app",
          contextSentence: "Let us play it by ear tomorrow.",
        },
        userId: "user-1",
        now: fixedNow,
      });

      expect(result.status).toBe("created");
      expect(result.item.normalizedLemma).toBe("play it by ear");
      expect(result.item.lookupStruggleCount).toBe(0);
      expect(result.item.sourceContexts).toHaveLength(1);
      expect(result.item.sourceContexts[0].sentence).toBe("Let us play it by ear tomorrow.");
      expect(typeof result.toastMessage).toBe("string");
      expect(result.toastMessage.length).toBeGreaterThan(0);
    });

    it("deduplicates case/whitespace/punctuation variants, increments struggle count, and appends unique context sentence", async () => {
      const existing = makeExistingItem();
      const existingItems = [existing];

      const result = await mergeOrCreateVocabItem({
        existingItems,
        incoming: {
          term: "  FIGURE   OUT! ",
          type: "phrasal_verb",
          primaryMeaningAr: "يفهم أو يلاقي حل",
          sourceType: "youtube",
          contextSentence: "I finally figured out the regex bug.",
          sourceUrl: "https://youtube.com/watch?v=abc",
        },
        userId: "user-1",
        now: fixedNow,
      });

      expect(result.status).toBe("deduplicated");
      expect(result.item.id).toBe(existing.id);
      expect(result.toastMessage).toContain("You already had this word");
      expect(result.item.lookupStruggleCount).toBe(existing.lookupStruggleCount + 1);
      expect(result.item.sourceContexts).toHaveLength(2);
      expect(result.item.sourceContexts.map((c) => c.sentence)).toContain(
        "I finally figured out the regex bug.",
      );
    });

    it("does not duplicate identical context sentences when deduplicating", async () => {
      const existing = makeExistingItem();

      const result = await mergeOrCreateVocabItem({
        existingItems: [existing],
        incoming: {
          term: "FIGURE OUT",
          type: "phrasal_verb",
          primaryMeaningAr: "يفهم أو يلاقي حل",
          sourceType: "gemini_app",
          contextSentence: "We need to figure out why the build failed.",
        },
        userId: "user-1",
        now: fixedNow,
      });

      expect(result.status).toBe("deduplicated");
      expect(result.item.lookupStruggleCount).toBe(1);
      expect(result.item.sourceContexts).toHaveLength(1);
    });
  });
});
