import type { CefrLevel } from "@/lib/types/domain";
import { CEFR_LEVELS } from "@/lib/levels";

export interface LevelQuestion {
  id: string;
  level: CefrLevel;
  /** A sentence to read first. */
  text?: string;
  prompt: string;
  options: string[];
  answer: string;
}

/** Two right answers pass a level and two wrong ones end the check, so it takes 2 or 3 questions per level. */
const NEEDED = 2;

/** Three questions per level, easy to hard. No listening: the check must work in a noisy place. */
export const LEVEL_QUESTIONS: LevelQuestion[] = [
  { id: "a1-1", level: "A1", prompt: "She ___ from Egypt.", options: ["are", "is", "am", "be"], answer: "is" },
  { id: "a1-2", level: "A1", prompt: "I ___ coffee every morning.", options: ["drinks", "drinking", "drink", "to drink"], answer: "drink" },
  { id: "a1-3", level: "A1", prompt: "How ___ is this bag? It's 200 pounds.", options: ["much", "many", "old", "long"], answer: "much" },

  { id: "a2-1", level: "A2", prompt: "Yesterday we ___ to the beach.", options: ["go", "gone", "are going", "went"], answer: "went" },
  { id: "a2-2", level: "A2", prompt: "This phone is ___ than my old one.", options: ["good", "better", "best", "more good"], answer: "better" },
  {
    id: "a2-3",
    level: "A2",
    text: "The shop is closed today, but it will open again tomorrow at nine.",
    prompt: "When can you buy something there?",
    options: ["Today", "Next week", "Tomorrow", "Never"],
    answer: "Tomorrow",
  },

  { id: "b1-1", level: "B1", prompt: "I ___ here since 2020.", options: ["have worked", "am working", "work", "worked"], answer: "have worked" },
  { id: "b1-2", level: "B1", prompt: "If it rains tomorrow, we ___ at home.", options: ["stayed", "would have stayed", "will stay", "had stayed"], answer: "will stay" },
  { id: "b1-3", level: "B1", prompt: "I'm looking forward to ___ you.", options: ["see", "seeing", "saw", "be seen"], answer: "seeing" },

  {
    id: "b2-1",
    level: "B2",
    prompt: "If I had known about the traffic, I ___ earlier.",
    options: ["will leave", "had left", "am leaving", "would have left"],
    answer: "would have left",
  },
  {
    id: "b2-2",
    level: "B2",
    prompt: "She's great at her job, ___ she sometimes misses deadlines.",
    options: ["even though", "despite", "because", "unless"],
    answer: "even though",
  },
  {
    id: "b2-3",
    level: "B2",
    text: "The meeting has been put off until Monday.",
    prompt: "What happened to the meeting?",
    options: ["It was cancelled", "It will be later than planned", "It already took place", "It moved online"],
    answer: "It will be later than planned",
  },

  {
    id: "c1-1",
    level: "C1",
    prompt: "Not until I got home ___ that I had lost my keys.",
    options: ["I realised", "I did realise", "did I realise", "realised I"],
    answer: "did I realise",
  },
  {
    id: "c1-2",
    level: "C1",
    prompt: "The report ___ over the main problem, so nobody noticed it.",
    options: ["glossed", "handed", "turned", "carried"],
    answer: "glossed",
  },
  {
    id: "c1-3",
    level: "C1",
    text: "The new policy is, at best, a partial solution.",
    prompt: "What does the writer think of the policy?",
    options: ["It is the best one possible", "It will surely fail", "It came too late", "It solves only some of the problem"],
    answer: "It solves only some of the problem",
  },

  {
    id: "c2-1",
    level: "C2",
    prompt: "Had it not been for her advice, I ___ the wrong job now.",
    options: ["will be doing", "would be doing", "had been doing", "am doing"],
    answer: "would be doing",
  },
  {
    id: "c2-2",
    level: "C2",
    text: "His apology rang hollow.",
    prompt: "How did the apology sound?",
    options: ["Too loud", "Very long", "Not sincere", "Surprisingly kind"],
    answer: "Not sincere",
  },
  {
    id: "c2-3",
    level: "C2",
    prompt: "She was loath ___ the offer, however generous it seemed.",
    options: ["to accept", "accepting", "accept", "for accepting"],
    answer: "to accept",
  },
];

export type LevelCheckStep =
  | { kind: "question"; question: LevelQuestion; number: number }
  | { kind: "result"; level: CefrLevel };

/**
 * Where the check is after `answers` (right or wrong, in the order asked). The learner's level is
 * the last one they passed, and A1 when they passed none.
 */
export function levelCheckStep(answers: readonly boolean[]): LevelCheckStep {
  let used = 0;
  let passed: CefrLevel = "A1";
  for (const level of CEFR_LEVELS) {
    let right = 0;
    let wrong = 0;
    for (const question of LEVEL_QUESTIONS.filter((item) => item.level === level)) {
      if (used === answers.length) return { kind: "question", question, number: used + 1 };
      if (answers[used++]) right += 1;
      else wrong += 1;
      if (right === NEEDED || wrong === NEEDED) break;
    }
    if (right < NEEDED) return { kind: "result", level: passed };
    passed = level;
  }
  return { kind: "result", level: passed };
}
