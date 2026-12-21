import { MAX_WORDS_PER_PASTE } from "@/lib/courses/parse";
import type { CefrLevel } from "@/lib/types/domain";
import type {
  ImportedGrammar,
  ImportedWord,
  SessionImportPreview,
} from "@/lib/courses/types";

/** Most slide text sent to the AI; a full session deck fits well under this. */
export const MAX_SLIDE_TEXT_CHARS = 24_000;
/** Most grammar rules kept from one session. */
export const MAX_GRAMMAR_PER_SESSION = 8;
/**
 * Byte limit for a save request. 40 words and 8 rules at their field limits,
 * with every Arabic character sent as a \uXXXX escape, come to about 430 KB.
 */
export const MAX_IMPORT_SAVE_BYTES = 640 * 1024;
const MAX_EXAMPLES_PER_RULE = 6;

/** File types the AI can read directly: PDFs (slides, worksheets) and photos of slides. */
const IMPORT_FILE_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;
export type ImportFileType = (typeof IMPORT_FILE_TYPES)[number];

export function isImportFileType(value: string): value is ImportFileType {
  return (IMPORT_FILE_TYPES as readonly string[]).includes(value);
}

/**
 * True for an IP address the server must never fetch: loopback, private,
 * link-local (cloud metadata), carrier-grade NAT, multicast and reserved ranges.
 */
export function isPrivateAddress(address: string): boolean {
  const ip = address.toLowerCase().replace(/^\[|\]$/g, "");
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(
    ip.startsWith("::ffff:") ? ip.slice(7) : ip,
  );
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (!ip.includes(":")) return false;
  return (
    ip === "::" ||
    ip === "::1" ||
    ip.startsWith("fc") ||
    ip.startsWith("fd") ||
    ip.startsWith("fe8") ||
    ip.startsWith("fe9") ||
    ip.startsWith("fea") ||
    ip.startsWith("feb") ||
    ip.startsWith("ff") ||
    ip.startsWith("::ffff:")
  );
}

/**
 * True for a public http(s) link the server may fetch for an import: no
 * credentials, no custom port, and no local or private host. The server also
 * checks the resolved addresses before each request.
 */
export function isPublicWebUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  if (!host.includes(".") && !host.includes(":")) return false;
  if (host === "localhost" || /\.(localhost|local|internal|home|lan)$/.test(host)) return false;
  return !isPrivateAddress(host);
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
 * The contents of each <script> element, found with forward-only searches so
 * a page full of unclosed "<script" tags can't make this slow.
 */
function scriptBodies(html: string): string[] {
  const lower = html.toLowerCase();
  const bodies: string[] = [];
  let from = 0;
  for (;;) {
    const open = lower.indexOf("<script", from);
    if (open === -1) break;
    const next = lower.charAt(open + 7);
    if (next && !/[\s>/]/.test(next)) {
      from = open + 7;
      continue;
    }
    const tagEnd = lower.indexOf(">", open + 7);
    if (tagEnd === -1) break;
    const close = lower.indexOf("</script", tagEnd + 1);
    if (close === -1) break;
    bodies.push(html.slice(tagEnd + 1, close));
    from = close + 8;
  }
  return bodies;
}

/**
 * Pulls readable strings out of JSON embedded in <script> tags. Some slide
 * tools render the deck in the browser, so the text only lives in that data.
 */
function textFromScriptData(html: string): string {
  const pieces: string[] = [];
  const seen = new Set<string>();
  const stringLiteral = /"((?:[^"\\]|\\.){12,600})"/g;
  for (const body of scriptBodies(html)) {
    for (const match of body.matchAll(stringLiteral)) {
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
const HIDDEN_BLOCKS = ["script", "style", "noscript", "svg", "template", "head", "nav", "footer", "form", "iframe"];
const BLOCK_OPEN = new RegExp(`<!--|<(${HIDDEN_BLOCKS.join("|")})\\b`, "gi");

/**
 * Removes comments and non-content elements (scripts, menus, forms…) in one
 * pass. Each closing tag is searched for at most once past where the last
 * search failed, so unclosed tags can't make this slow (no regex backtracking).
 */
export function stripHiddenBlocks(html: string): string {
  const lower = html.toLowerCase();
  const noCloseAfter = new Map<string, number>();
  const parts: string[] = [];
  let cursor = 0;
  BLOCK_OPEN.lastIndex = 0;
  for (let match = BLOCK_OPEN.exec(html); match; match = BLOCK_OPEN.exec(html)) {
    const start = match.index;
    if (start < cursor) continue;
    const closer = match[1] ? `</${match[1].toLowerCase()}` : "-->";
    const failedFrom = noCloseAfter.get(closer);
    const end = failedFrom !== undefined && failedFrom <= start ? -1 : lower.indexOf(closer, start + match[0].length);
    if (end === -1) {
      // Unclosed: drop just the opening marker and remember there's no closer ahead.
      noCloseAfter.set(closer, Math.min(failedFrom ?? start, start));
      parts.push(html.slice(cursor, start), " ");
      cursor = start + match[0].length;
      BLOCK_OPEN.lastIndex = cursor;
      continue;
    }
    const after = closer === "-->" ? end + 3 : lower.indexOf(">", end);
    parts.push(html.slice(cursor, start), " ");
    cursor = after === -1 ? html.length : after + (closer === "-->" ? 0 : 1);
    BLOCK_OPEN.lastIndex = cursor;
  }
  parts.push(html.slice(cursor));
  return parts.join("");
}

/** The page's <title> text, found with forward-only searches. */
function pageTitle(html: string): string {
  const lower = html.toLowerCase();
  const open = lower.indexOf("<title");
  if (open === -1) return "";
  const tagEnd = lower.indexOf(">", open);
  if (tagEnd === -1) return "";
  const close = lower.indexOf("</title", tagEnd + 1);
  if (close === -1) return "";
  return decodeHtmlEntities(html.slice(tagEnd + 1, close)).trim();
}

/**
 * Replaces every remaining tag with a space in one pass. Once a "<" has no
 * ">" after it, no later "<" can either, so the rest is kept as text.
 */
function stripTags(html: string): string {
  const parts: string[] = [];
  let cursor = 0;
  for (;;) {
    const open = html.indexOf("<", cursor);
    if (open === -1) break;
    const close = html.indexOf(">", open + 1);
    if (close === -1) break;
    parts.push(html.slice(cursor, open), " ");
    cursor = close + 1;
  }
  parts.push(html.slice(cursor));
  return parts.join("");
}

export function htmlToText(html: string): string {
  const title = pageTitle(html);

  const body = stripTags(
    stripHiddenBlocks(html)
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote|td|th)>/gi, "\n"),
  );
  let text = collapseLines(decodeHtmlEntities(body));

  // Very little visible text means the deck is drawn by script: read its data.
  if (text.length < 300) {
    const scriptText = collapseLines(textFromScriptData(html));
    if (scriptText.length > text.length) text = scriptText;
  }

  const combined = title && !text.startsWith(title) ? `${title}\n${text}` : text;
  return combined.slice(0, MAX_SLIDE_TEXT_CHARS);
}

export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const satisfies readonly CefrLevel[];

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
    const ipa = cleanString(item.ipa, 120);
    const cefrLevel = CEFR_LEVELS.find((level) => level === item.cefrLevel);
    words.push({
      term,
      meaningAr: cleanString(item.meaningAr, 200),
      exampleEn: cleanString(item.exampleEn, 300),
      ...(ipa ? { ipa } : {}),
      ...(cefrLevel ? { cefrLevel } : {}),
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

  // Unrelated content is rejected outright, even if the model listed a few words anyway.
  const isLessonMaterial = data.isLessonMaterial !== false;
  if (!isLessonMaterial) return { isLessonMaterial, sessionTitle: "", words: [], grammar: [] };

  return {
    isLessonMaterial,
    sessionTitle: cleanString(data.sessionTitle, 160),
    words,
    grammar,
  };
}
