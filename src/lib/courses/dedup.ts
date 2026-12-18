import { normalizeLemma } from "@/lib/fsrs/dedup";

const ARTICLES = new Set(["a", "an", "the"]);

/** Rough stem for one English word, so inflected forms of a phrase match. */
function stemToken(token: string): string {
  let t = token.replace(/['’]s$/, "");
  if (t.length > 4 && /ies$/.test(t)) t = `${t.slice(0, -3)}y`;
  else if (t.length > 4 && /ied$/.test(t)) t = `${t.slice(0, -3)}y`;
  else if (t.length > 5 && /ing$/.test(t)) t = t.slice(0, -3);
  else if (t.length > 4 && /ed$/.test(t)) t = t.slice(0, -2);
  else if (t.length > 4 && /(ches|shes|sses|xes|oes)$/.test(t)) t = t.slice(0, -2);
  else if (t.length > 3 && /[^s]s$/.test(t)) t = t.slice(0, -1);
  // Doubled final consonant ("stopped" -> "stopp" -> "stop") and silent e ("moving" / "move").
  if (/([b-df-hj-np-tv-z])\1$/.test(t) && !/(ll|ss|ff|zz)$/.test(t)) t = t.slice(0, -1);
  return t.replace(/e$/, "");
}

/**
 * Loose identity for a word or phrase: lowercased, articles dropped, each word
 * roughly stemmed. "worried about" and "worry about", or "take risks" and
 * "take a risk", share a key; different words do not.
 */
export function looseTermKey(term: string): string {
  return normalizeLemma(term)
    .split(/[\s-]+/)
    .filter((token) => token && !ARTICLES.has(token))
    .map(stemToken)
    .join(" ");
}

function titleTokens(title: string): Set<string> {
  return new Set(
    normalizeLemma(title.replace(/\([^)]*\)/g, " "))
      .split(/[^\p{L}\p{N}']+/u)
      .filter((token) => token.length > 1 && !ARTICLES.has(token))
      .map(stemToken),
  );
}

/**
 * True when two grammar rule titles name the same topic ("First conditional"
 * and "The first conditional (real future)"), so a rule isn't saved twice.
 */
export function isSameGrammarTopic(a: string, b: string): boolean {
  const left = titleTokens(a);
  const right = titleTokens(b);
  if (left.size === 0 || right.size === 0) return false;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  const smaller = Math.min(left.size, right.size);
  const union = left.size + right.size - shared;
  return shared === smaller || shared / union >= 0.6;
}
