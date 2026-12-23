import { normalizeLemma } from "@/lib/fsrs/dedup";

const ARTICLES = new Set(["a", "an", "the"]);
const IRREGULAR_S = /(ss|us|is|ous|news)$/;

/**
 * The forms one English word could be the inflection of. Only suffixes that
 * really inflect are removed, and a removed "-ing"/"-ed" may also have dropped
 * a silent "e", so both stems are kept: "taking" -> taking, tak, take.
 */
function tokenForms(token: string): Set<string> {
  const t = token.replace(/['’]s$/, "");
  const forms = new Set([t]);
  const add = (stem: string) => {
    if (stem.length < 2) return;
    forms.add(stem);
    if (/([b-df-hj-np-tv-z])\1$/.test(stem) && !/(ll|ss|ff|zz)$/.test(stem)) forms.add(stem.slice(0, -1));
    forms.add(`${stem}e`);
  };
  if (t.length > 4 && /ies$/.test(t)) forms.add(`${t.slice(0, -3)}y`);
  else if (t.length > 4 && /ied$/.test(t)) forms.add(`${t.slice(0, -3)}y`);
  else if (t.length > 4 && /ing$/.test(t)) add(t.slice(0, -3));
  else if (t.length > 3 && /ed$/.test(t)) add(t.slice(0, -2));
  else if (t.length > 4 && /(ches|shes|sses|xes|oes)$/.test(t)) forms.add(t.slice(0, -2));
  else if (t.length > 4 && /s$/.test(t) && !IRREGULAR_S.test(t)) forms.add(t.slice(0, -1));
  return forms;
}

function termTokens(term: string): string[] {
  return normalizeLemma(term)
    .split(/[\s-]+/)
    .filter((token) => token && !ARTICLES.has(token));
}

function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  // One side must be the base form the other inflects; a shared stem alone
  // ("severe" / "sever") is not enough.
  return tokenForms(a).has(b) || tokenForms(b).has(a);
}

/**
 * True when two words or phrases are the same entry in different inflections:
 * "worried about" / "worry about", "take risks" / "take a risk",
 * "taking a risk" / "take a risk". Different words ("new" / "news",
 * "severe" / "sever", "carry on" / "carry out") stay apart.
 */
export function isSameTerm(a: string, b: string): boolean {
  const left = termTokens(a);
  const right = termTokens(b);
  if (left.length === 0 || left.length !== right.length) return false;
  return left.every((token, index) => sameWord(token, right[index]!));
}

// Words that don't change which grammar rule a title names.
const TITLE_FILLER = new Set([
  ...ARTICLES,
  "and", "or", "vs", "versus", "with", "of", "for", "in", "on", "to", "using", "use", "uses",
  "rule", "rules", "form", "forms", "tense", "structure", "grammar",
]);

function titleTokens(title: string): string[] {
  return normalizeLemma(title.replace(/\([^)]*\)/g, " "))
    .split(/[^\p{L}\p{N}']+/u)
    .filter((token) => token.length > 0 && !TITLE_FILLER.has(token));
}

const GENERIC_LABEL_WORDS = new Set([
  "modal", "modals", "verb", "verbs", "tense", "tenses", "grammar", "rule", "rules", "focus",
  "review", "revision", "structure", "structures", "language", "point", "points", "key",
  "unit", "lesson", "session", "part", "topic",
]);

/** A label like "Modals", "Grammar focus" or "Unit 3" that says nothing about which rule it is. */
function isGenericLabel(label: string): boolean {
  const tokens = normalizeLemma(label).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return tokens.length > 0 && tokens.every((token) => GENERIC_LABEL_WORDS.has(token) || /^\d+$/.test(token));
}

/** A title without the differences in letter case and spacing. */
export function titleKey(title: string): string {
  return title.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * True when two grammar rule titles name the same rule ("First conditional"
 * and "The first conditional (real future)"). Every meaningful word must match,
 * so "Present perfect" and "Present perfect continuous" stay different rules.
 * "in / on" has no such word, so it only matches itself. A heading like "Grammar focus" names
 * no rule, so it never matches: see `isSameGrammarRule`.
 */
export function isSameGrammarTopic(a: string, b: string): boolean {
  // "Modals: must / have to" names the same rule as "must and have to": a label
  // before a colon may be dropped, but every remaining word must still match.
  const variants = (title: string) => {
    const colon = title.indexOf(":");
    const rest = colon > 0 ? title.slice(colon + 1) : "";
    return rest.trim() && isGenericLabel(title.slice(0, colon)) ? [title, rest] : [title];
  };
  return variants(a).some((left) => variants(b).some((right) => sameTitleTokens(left, right)));
}

/** The same topic, or the same explanation under the same heading ("Grammar focus" fits many rules). */
export function isSameGrammarRule(a: GrammarRule, b: GrammarRule): boolean {
  return (
    isSameGrammarTopic(a.title, b.title) ||
    (titleKey(a.title) === titleKey(b.title) && a.explanationAr.trim() === b.explanationAr.trim())
  );
}

interface GrammarRule {
  title: string;
  explanationAr: string;
}

function sameTitleTokens(a: string, b: string): boolean {
  if (isGenericLabel(a) || isGenericLabel(b)) return false;
  const left = titleTokens(a);
  const right = titleTokens(b);
  if (left.length === 0 && right.length === 0) return titleKey(a) === titleKey(b);
  if (left.length !== right.length) return false;
  const unmatched = [...right];
  for (const token of left) {
    const index = unmatched.findIndex((other) => sameWord(token, other));
    if (index === -1) return false;
    unmatched.splice(index, 1);
  }
  return true;
}
