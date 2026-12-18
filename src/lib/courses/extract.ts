import { MAX_WORDS_PER_PASTE } from "@/lib/courses/parse";
import type {
  ImportedGrammar,
  ImportedWord,
  SessionImportPreview,
} from "@/lib/courses/types";

/** Most slide text sent to the AI; a full session deck fits well under this. */
export const MAX_SLIDE_TEXT_CHARS = 24_000;
/** Most grammar rules kept from one session. */
export const MAX_GRAMMAR_PER_SESSION = 8;
const MAX_EXAMPLES_PER_RULE = 6;

/** Hosts that serve the course's slides (Gamma decks and Genially pre-sessions). */
const PRESENTATION_HOST_SUFFIXES = ["gamma.site", "gamma.app", "genially.com"];

/**
 * True for an https link to a Gamma or Genially presentation. Only these hosts
 * are fetched by the server, so a pasted link can't be used to reach anything else.
 */
export function isAllowedPresentationUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) {
    return false;
  }
  const host = url.hostname.toLowerCase();
  return PRESENTATION_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`),
  );
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  ndash: "–",
  mdash: "—",
  hellip: "…",
};

export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const code =
        entity[1] === "x" || entity[1] === "X"
          ? Number.parseInt(entity.slice(2), 16)
          : Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

function collapseLines(text: string): string {
  return text
    .split("\n")
    .map((line) => line.replace(/[ \t\f\v\u00a0]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * Pulls readable strings out of JSON embedded in <script> tags. Some slide
 * tools render the deck in the browser, so the text only lives in that data.
 */
function textFromScriptData(html: string): string {
  const pieces: string[] = [];
  const seen = new Set<string>();
  const stringLiteral = /"((?:[^"\\]|\\.){12,600})"/g;
  for (const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    for (const match of script[1].matchAll(stringLiteral)) {
      let value: string;
      try {
        value = JSON.parse(`"${match[1]}"`) as string;
      } catch {
        continue;
      }
      value = decodeHtmlEntities(value.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
      // Keep sentence-like text; skip ids, urls, css and code.
      if (value.split(" ").length < 3) continue;
      if (/https?:|[{}<>;=]|\\u|^[\w-]+(\.[\w-]+)+$/.test(value)) continue;
      if (!/[a-z]{3}/i.test(value)) continue;
      if (seen.has(value)) continue;
      seen.add(value);
      pieces.push(value);
    }
  }
  return pieces.join("\n");
}

/** Turns a presentation page into plain text, one block per line. */
export function htmlToText(html: string): string {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : "";

  const body = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote|td|th)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  let text = collapseLines(decodeHtmlEntities(body));

  // Very little visible text means the deck is drawn by script: read its data.
  if (text.length < 300) {
    const scriptText = collapseLines(textFromScriptData(html));
    if (scriptText.length > text.length) text = scriptText;
  }

  const combined = title && !text.startsWith(title) ? `${title}\n${text}` : text;
  return combined.slice(0, MAX_SLIDE_TEXT_CHARS);
}

function cleanString(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, maxLength) : "";
}

/**
 * Validates what the AI returned: trims every field, drops empty or duplicate
 * entries, and caps the counts so the save step stays within its limits.
 */
export function normalizeSessionPreview(raw: unknown): SessionImportPreview {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;

  const words: ImportedWord[] = [];
  const seenTerms = new Set<string>();
  for (const entry of Array.isArray(data.words) ? data.words : []) {
    const item = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    const term = cleanString(item.term, 80).replace(/^(?:[-*•]\s*|\d+[.)]\s+)/, "");
    const key = term.toLowerCase();
    if (!term || seenTerms.has(key)) continue;
    seenTerms.add(key);
    words.push({
      term,
      meaningAr: cleanString(item.meaningAr, 200),
      exampleEn: cleanString(item.exampleEn, 300),
    });
    if (words.length >= MAX_WORDS_PER_PASTE) break;
  }

  const grammar: ImportedGrammar[] = [];
  for (const entry of Array.isArray(data.grammar) ? data.grammar : []) {
    const item = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    const title = cleanString(item.title, 160);
    const explanationAr = typeof item.explanationAr === "string"
      ? item.explanationAr.trim().slice(0, 4000)
      : "";
    if (!title || !explanationAr) continue;
    const examples = (Array.isArray(item.examples) ? item.examples : [])
      .map((example) => cleanString(example, 300))
      .filter(Boolean)
      .slice(0, MAX_EXAMPLES_PER_RULE);
    grammar.push({ title, explanationAr, examples });
    if (grammar.length >= MAX_GRAMMAR_PER_SESSION) break;
  }

  return {
    sessionTitle: cleanString(data.sessionTitle, 160),
    words,
    grammar,
  };
}
