import type { CefrLevel } from "@/lib/types/domain";

/** Maximum words accepted in one paste, to keep AI enrichment within a request. */
export const MAX_WORDS_PER_PASTE = 40;

export interface ParsedWordLine {
  term: string;
  meaning?: string;
  /** Example sentence from the class material, kept as the word's context. */
  example?: string;
  ipa?: string;
  cefrLevel?: CefrLevel;
}

const BULLET_PREFIX = /^\s*(?:[-*•▪◦·]|\d+[.)])\s+/;
// "term - meaning", "term – meaning", "term = meaning", "term: meaning", or a tab.
const TERM_SEPARATOR = /\t|\s+[-–—=]\s+|:\s+/;

function stripBullet(line: string): string {
  return line.replace(BULLET_PREFIX, "").trim();
}

/**
 * Splits pasted lesson vocabulary into terms with optional meanings.
 * One entry per line; duplicates (case-insensitive) are dropped.
 */
export function parseWordLines(text: string): ParsedWordLine[] {
  const seen = new Set<string>();
  const result: ParsedWordLine[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = stripBullet(rawLine);
    if (!line) continue;

    const match = TERM_SEPARATOR.exec(line);
    const term = (match ? line.slice(0, match.index) : line).trim();
    const meaning = match ? line.slice(match.index + match[0].length).trim() : "";
    if (!term) continue;

    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    result.push(meaning ? { term, meaning } : { term });
  }

  return result;
}

/** Splits pasted grammar examples into one sentence per non-empty line. */
export function parseExampleLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map(stripBullet)
    .filter((line) => line.length > 0);
}

const ARABIC_CHARS = /[\u0600-\u06FF]/;

/** True when the text contains Arabic script (used to pick text direction). */
export function containsArabic(text: string): boolean {
  return ARABIC_CHARS.test(text);
}
