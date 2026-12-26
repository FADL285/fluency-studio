export interface SentenceGap {
  /** The sentence with its word replaced by a blank. */
  prompt: string;
  answer: string;
  /** The words the rule chooses between, as its title lists them. */
  choices: string[];
}

const BLANK = "_____";
const WORD = "[A-Za-z]+(?:['’][A-Za-z]+)?";
/** Single words listed side by side: "have/has", "for and since", "in, on or at". */
const WORD_LIST = new RegExp(`${WORD}(?:\\s*(?:/|,(?:\\s*(?:and|or)\\b)?|\\b(?:and|or|vs\\.?|versus)(?=\\s))\\s*${WORD})+`, "gi");
const SEPARATOR = /\s*(?:\/|,(?:\s*(?:and|or)\b)?)\s*|\s+(?:and|or|vs\.?|versus)\s+/i;

const plain = (word: string) => word.toLowerCase().replace(/’/g, "'");

/** The words a rule chooses between, read from a title such as "Should and shouldn't (advice)". */
function choicesIn(title: string): string[] {
  const words = (title.match(WORD_LIST) ?? []).flatMap((list) => list.split(SEPARATOR));
  return [...new Set(words.map(plain).filter(Boolean))];
}

/**
 * Turns a rule's example into a sentence to complete, when the rule's title names the words to
 * choose between. Null when it doesn't, or when the example has none or several of them: then
 * nothing says for sure which word the rule is about.
 */
export function gapForRule(title: string, sentence: string): SentenceGap | null {
  const choices = choicesIn(title);
  if (choices.length < 2) return null;
  const matches = [...sentence.matchAll(new RegExp(WORD, "g"))].filter(([word]) => choices.includes(plain(word)));
  if (matches.length !== 1) return null;
  const [{ 0: answer, index }] = matches;
  return {
    prompt: sentence.slice(0, index) + BLANK + sentence.slice(index + answer.length),
    answer,
    choices,
  };
}
