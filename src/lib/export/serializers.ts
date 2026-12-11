import type { GrammarNoteDto, VocabItemDto } from "@/lib/types/domain";

export interface VaultExportPayload {
  vocab: VocabItemDto[];
  grammar: GrammarNoteDto[];
}

/**
 * Serializes vocabulary items and grammar notes into a timestamped JSON vault backup.
 */
export function exportVaultToJson({ vocab, grammar }: VaultExportPayload): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      vocab,
      grammar,
    },
    null,
    2,
  );
}

/**
 * Neutralizes spreadsheet formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`)
 * and escapes a single CSV field strictly according to RFC-4180.
 */
function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe =
    typeof value !== "number" && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Exports vocabulary items to an RFC-4180 compliant CSV string with header row.
 */
export function exportVocabToCsv(vocab: VocabItemDto[]): string {
  const headers = [
    "term",
    "normalizedLemma",
    "type",
    "cefrLevel",
    "register",
    "region",
    "ipa",
    "primaryMeaningAr",
    "firstExampleEn",
    "firstExampleAr",
    "tags",
    "sourceType",
    "lookupStruggleCount",
    "createdAt",
  ];

  const rows = vocab.map((item) => {
    const firstExample = item.examples[0];
    return [
      item.term,
      item.normalizedLemma,
      item.type,
      item.cefrLevel ?? "",
      item.register ?? "",
      item.region,
      item.ipa ?? "",
      item.primaryMeaningAr,
      firstExample?.sentenceEn ?? "",
      firstExample?.meaningAr ?? "",
      item.tags.join("|"),
      item.sourceType,
      item.lookupStruggleCount,
      item.createdAt,
    ]
      .map(escapeCsvCell)
      .join(",");
  });

  return [headers.join(","), ...rows].join("\r\n");
}

function sanitizeTsvCell(value: string): string {
  return value.replace(/[\t\r\n]+/g, " ").trim();
}

/**
 * Exports vocabulary items as an Anki-importable TSV file (`Front\tBack\tTags`).
 */
export function exportVocabToAnkiTsv(vocab: VocabItemDto[]): string {
  const directives = [
    "#separator:tab",
    "#html:false",
    "#columns:Front\tBack\tTags",
  ];

  const lines = vocab.map((item) => {
    const front = sanitizeTsvCell(item.term);
    const ipaPart = item.ipa ? `${item.ipa} ` : "";
    const firstExample = item.examples[0]
      ? ` | Example: ${item.examples[0].sentenceEn}`
      : "";
    const back = sanitizeTsvCell(`${ipaPart}${item.primaryMeaningAr}${firstExample}`);
    const tags = sanitizeTsvCell(
      item.tags
        .map((tag) => tag.trim().replace(/\s+/g, "_"))
        .filter(Boolean)
        .join(" "),
    );

    return `${front}\t${back}\t${tags}`;
  });

  return [...directives, ...lines].join("\n");
}
