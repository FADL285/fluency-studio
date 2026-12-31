import { shuffled, type Random } from "@/lib/shuffled";
import type { SoundPair, WeakSoundRecordDto } from "@/lib/speaking/types";

/** What a drill plays or asks for. Rounds are random, so an answer can't be learned by its place. */

/** One word read aloud; the learner picks which of the pair it was. */
export interface ListeningQuestion {
  options: SoundPair;
  answer: string;
}

/** What the learner says into the microphone. */
export type SayPrompt = { kind: "words"; words: string[] } | { kind: "sentence"; sentence: string };

const LISTENING_QUESTIONS = 6;
const SPOKEN_WORDS = 4;

/** Half the answers have the sound and half do not, so always picking one side scores half. */
export function listeningRound(pairs: readonly SoundPair[], random: Random = Math.random): ListeningQuestion[] {
  const asked = shuffled(pairs, random).slice(0, LISTENING_QUESTIONS);
  const sides = shuffled(asked.map((_, i) => i % 2), random);
  return asked.map((pair, i) => ({ options: pair, answer: pair[sides[i]] }));
}

/** Words with the sound and one it gets mixed up with, each from its own pair. */
function wordsToSay(pairs: readonly SoundPair[], random: Random): string[] {
  const [contrast, ...rest] = shuffled(pairs, random).slice(0, SPOKEN_WORDS);
  return shuffled([contrast[1], ...rest.map(([withSound]) => withSound)], random);
}

/** Words first, when the sound has pairs, then its sentences one by one, then around again. */
export function sayPrompt(
  sound: Pick<WeakSoundRecordDto, "pairs" | "drillSentences">,
  turn: number,
  random: Random = Math.random,
): SayPrompt {
  const wordRounds = sound.pairs.length > 0 ? 1 : 0;
  const place = turn % (wordRounds + sound.drillSentences.length);
  return place < wordRounds
    ? { kind: "words", words: wordsToSay(sound.pairs, random) }
    : { kind: "sentence", sentence: sound.drillSentences[place - wordRounds] };
}
