import type { LessonDetailDto, QuizItem } from "@/lib/courses/types";
import { normalizeLemma } from "@/lib/fsrs/dedup";
import { letterHint, maskTermInSentence } from "@/lib/fsrs/recall-prompts";
import { gapForRule } from "@/lib/grammar/sentence-gap";
import type { GrammarNoteDto, VocabItemDto } from "@/lib/types/domain";

interface QuestionBase {
  item: QuizItem;
  /** The right answer, and what the learner reads and hears after answering. */
  answer: string;
}

/** A word to pick, for its meaning or for the blank in a sentence. */
interface ChooseQuestion extends QuestionBase {
  kind: "choose";
  /** The sentence with a blank, when there is one. */
  prompt: string | null;
  /** The word's meaning, or what the sentence means when the question is about a rule. */
  meaningAr: string | null;
  /** The rule being asked about, or null for a word. */
  rule: string | null;
  options: string[];
  /** The whole sentence, to show after the answer. */
  sentence: string | null;
}

/** A word to write from its meaning. */
interface TypeQuestion extends QuestionBase {
  kind: "type";
  prompt: string | null;
  meaningAr: string;
  hint: string;
  sentence: string | null;
}

/** One of a rule's sentences to put back in order. */
interface OrderQuestion extends QuestionBase {
  kind: "order";
  rule: string;
  tiles: string[];
}

export type QuizQuestion = ChooseQuestion | TypeQuestion | OrderQuestion;

const MAX_QUESTIONS = 8;
const MAX_RULES = 3;
/** Fewer than this is not worth calling a quiz. */
export const MIN_QUIZ_QUESTIONS = 3;
const MAX_OPTIONS = 4;
const ORDER_WORDS = { min: 4, max: 10 };

type Random = () => number;

function shuffled<T>(items: readonly T[], random: Random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function wordQuestion(word: VocabItemDto, kind: "type" | "choose", others: string[], random: Random): QuizQuestion {
  const sentences = [...word.sourceContexts.map(({ sentence }) => sentence), ...word.examples.map((e) => e.sentenceEn)];
  const sentence = sentences.find((text) => maskTermInSentence(text, word.term) !== null) ?? null;
  const shared = {
    item: { itemType: "vocab" as const, itemId: word.id },
    answer: word.term,
    meaningAr: word.primaryMeaningAr,
    prompt: sentence && maskTermInSentence(sentence, word.term),
    sentence,
  };
  if (kind === "type") return { ...shared, kind, hint: letterHint(word.term) };
  const options = shuffled([word.term, ...shuffled(others, random).slice(0, MAX_OPTIONS - 1)], random);
  return { ...shared, kind, rule: null, options };
}

/** The sentence's words out of order, or null when it is too short, too long or not one plain sentence. */
function orderTiles(sentence: string, random: Random): string[] | null {
  const words = sentence.trim().replace(/[.!?]+$/, "").split(/\s+/);
  const isPlain = /^[A-Za-z0-9 ,'’-]+$/.test(words.join(" "));
  if (!isPlain || words.length < ORDER_WORDS.min || words.length > ORDER_WORDS.max) return null;
  const tiles = shuffled(words, random);
  // A shuffle can land on the right order: moving one word fixes that.
  return tiles.join(" ") === words.join(" ") ? [...words.slice(1), words[0]] : tiles;
}

const MODAL = /^(?:can|could|may|might|must|shall|should|will|would|ca|wo|sha)(?:n't|not)?$/;
const NEGATIVE = /(?:n't|not)$/;

/** Whether a sentence stays correct with either word, as with "should" and "shouldn't". */
function mayAllFit(choices: string[]): boolean {
  const negatives = choices.filter((choice) => NEGATIVE.test(choice)).length;
  return choices.filter((choice) => MODAL.test(choice)).length > 1 || (negatives > 0 && negatives < choices.length);
}

function ruleQuestion(note: GrammarNoteDto, random: Random): QuizQuestion | null {
  const item = { itemType: "grammar" as const, itemId: note.id };
  const examples = shuffled(note.examples, random).map(({ sentenceEn, meaningAr }) => ({
    sentence: sentenceEn.trim(),
    meaningAr: meaningAr || null,
  }));
  for (const { sentence, meaningAr } of examples) {
    const gap = gapForRule(note.title, sentence);
    const answer = gap?.choices.find((choice) => isRightAnswer(choice, gap.answer));
    // When several words fit, only what the sentence means says which one is right.
    if (gap && answer && (meaningAr || !mayAllFit(gap.choices))) {
      return {
        kind: "choose", item, answer, prompt: gap.prompt, meaningAr, rule: note.title, options: gap.choices, sentence,
      };
    }
  }
  for (const { sentence } of examples) {
    const tiles = orderTiles(sentence, random);
    if (tiles) return { kind: "order", item, answer: sentence, rule: note.title, tiles };
  }
  return null;
}

/** A word still waiting for its meaning can't be asked, and a correction is a whole sentence. */
export function isAskable(word: Pick<VocabItemDto, "primaryMeaningAr" | "type">): boolean {
  return Boolean(word.primaryMeaningAr) && word.type !== "correction";
}

/**
 * A short quiz on one lesson, made from its own words and sentences, so it needs no AI. Words the
 * learner had to look up again come first, and taking it again asks about others.
 */
export function buildLessonQuiz(
  { words, grammar }: Pick<LessonDetailDto, "words" | "grammar">,
  random: Random = Math.random,
): QuizQuestion[] {
  const rules = shuffled(grammar, random)
    .map((note) => ruleQuestion(note, random))
    .filter((question) => question !== null)
    .slice(0, MAX_RULES);
  const askable = words.filter(isAskable);
  const asked = shuffled(askable, random)
    .sort((a, b) => Number(b.lookupStruggleCount > 0) - Number(a.lookupStruggleCount > 0))
    .slice(0, MAX_QUESTIONS - rules.length)
    .map((word, index) => {
      const others = askable
        // Two words with one meaning would both be right.
        .filter((other) => other.id !== word.id && other.primaryMeaningAr !== word.primaryMeaningAr)
        .map(({ term }) => term);
      return wordQuestion(word, index % 2 === 0 || others.length < 2 ? "type" : "choose", others, random);
    });
  const questions = shuffled([...asked, ...rules], random);
  return questions.length >= MIN_QUIZ_QUESTIONS ? questions : [];
}

/** Lower case letters and digits with single spaces, without a leading "to" or article. */
function plainAnswer(text: string): string {
  return normalizeLemma(text.replace(/’/g, "'"))
    .replace(/-/g, " ")
    .replace(/^(?:to|a|an|the) (?=\S)/, "");
}

export function isRightAnswer(given: string, answer: string): boolean {
  // The whole text first: "the" alone, or "to" in a gap, is an answer and not a leading word.
  return normalizeLemma(given) === normalizeLemma(answer) || plainAnswer(given) === plainAnswer(answer);
}

/** One letter wrong, missing, extra or swapped with its neighbor: a typing slip, not a forgotten word. */
export function isNearMiss(given: string, answer: string): boolean {
  const [a, b] = [plainAnswer(given), plainAnswer(answer)];
  if (a === b || b.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start += 1;
  const restA = a.slice(start);
  const restB = b.slice(start);
  return (
    restA.slice(1) === restB.slice(1) ||
    restA.slice(1) === restB ||
    restA === restB.slice(1) ||
    (restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2))
  );
}
