import { describe, expect, it } from "vitest";
import {
  exportVaultToJson,
  exportVocabToAnkiTsv,
  exportVocabToCsv,
} from "@/lib/export/serializers";
import type { GrammarNoteDto, VocabItemDto } from "@/lib/types/domain";

describe("Export serializers (@/lib/export/serializers)", () => {
  const sampleVocab: VocabItemDto[] = [
    {
      id: "vocab-1",
      userId: "user-1",
      term: 'figure "out", fast',
      normalizedLemma: "figure out fast",
      type: "phrasal_verb",
      register: "work_safe",
      region: "Both",
      ipa: "/ˈfɪɡjər aʊt/",
      primaryMeaningAr: 'يفهم، أو "يلاقي حل"',
      allMeanings: [],
      nuanceAr: null,
      mnemonicAr: null,
      examples: [
        {
          sentenceEn: "Let us figure out the root cause quickly.",
          meaningAr: "خلينا نلاقي السبب الأساسي بسرعة.",
          contextTag: "tech",
        },
      ],
      cefrLevel: "B2",
      tags: ["phrasal-verb", "work"],
      sourceType: "gemini_app",
      sourceUrl: null,
      sourceContexts: [],
      lookupStruggleCount: 2,
      createdAt: "2026-05-01T10:00:00.000Z",
      updatedAt: "2026-05-01T10:00:00.000Z",
    },
  ];

  const sampleGrammar: GrammarNoteDto[] = [
    {
      id: "grammar-1",
      userId: "user-1",
      title: "Present Perfect vs Past Simple",
      cefrLevel: "B1",
      explanationAr: "المضارع التام بيربط الماضي بالحاضر.",
      commonMistakesAr: "ما تستخدمش since مع مدة زمنية كاملة، استخدم for.",
      examples: [
        {
          sentenceEn: "I have lived in Cairo for five years.",
          meaningAr: "عايش في القاهرة بقالي خمس سنين.",
        },
      ],
      youtubeVideoId: null,
      miniQuiz: [],
      sourceType: "curated",
      createdAt: "2026-05-01T10:00:00.000Z",
    },
  ];

  it("exportVaultToJson outputs valid JSON with exportedAt, vocab, and grammar", () => {
    const jsonString = exportVaultToJson({ vocab: sampleVocab, grammar: sampleGrammar });
    const parsed = JSON.parse(jsonString);

    expect(typeof parsed.exportedAt).toBe("string");
    expect(Number.isNaN(new Date(parsed.exportedAt).getTime())).toBe(false);
    expect(parsed.vocab).toEqual(sampleVocab);
    expect(parsed.grammar).toEqual(sampleGrammar);
  });

  it("exportVocabToCsv outputs RFC-4180 CSV with header row and escaped quotes/commas", () => {
    const csv = exportVocabToCsv(sampleVocab);
    const lines = csv.trim().split(/\r?\n/);

    expect(lines.length).toBe(2);
    expect(lines[0].toLowerCase()).toContain("term");
    expect(lines[1]).toContain('"figure ""out"", fast"');
    expect(lines[1]).toContain('"يفهم، أو ""يلاقي حل"""');
  });

  it("exportVocabToAnkiTsv outputs tab-separated Front\\tBack\\tTags lines with term, IPA, meaning, and first example", () => {
    const tsv = exportVocabToAnkiTsv(sampleVocab);
    const lines = tsv
      .trim()
      .split(/\r?\n/)
      .filter((line) => line.length > 0 && !line.startsWith("#"));

    const itemLine = lines.find((line) => line.includes('figure "out", fast') || line.includes("figure"));
    expect(itemLine).toBeDefined();

    const columns = itemLine!.split("\t");
    expect(columns.length).toBeGreaterThanOrEqual(3);
    expect(columns[0]).toContain('figure "out", fast');
    expect(columns[1]).toContain("/ˈfɪɡjər aʊt/");
    expect(columns[1]).toContain('يفهم، أو "يلاقي حل"');
    expect(columns[1]).toContain("Let us figure out the root cause quickly.");
    expect(columns[2]).toContain("phrasal-verb");
  });
});
