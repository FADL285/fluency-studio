import "server-only";
import { z } from "zod";
import { askAi, type NoAiAnswer } from "@/lib/ai/ask";
import type { AiAttachment } from "@/lib/ai/attachment";
import type { SayPrompt } from "@/lib/speaking/sound-rounds";
import type { CheckedWord, SoundCheckDto, WeakSoundRecordDto } from "@/lib/speaking/types";

/**
 * Listens to a sound drill. A model told what the learner meant to say tends to hear it, so for
 * single words it is not told: it picks which word of each pair it heard, and the comparison
 * happens here.
 */

/** `silent`: the AI heard no words. `unclear`: it heard some and could not judge any. */
export type SoundCheck =
  | { ok: true; data: SoundCheckDto }
  | { ok: false; reason: "silent" }
  | { ok: false; reason: "unclear" }
  | NoAiAnswer;

const UNCLEAR = "unclear";

/** Whether this is something the drill for `sound` asks for. */
export function isDrillOf(sound: WeakSoundRecordDto, said: SayPrompt): boolean {
  return said.kind === "words"
    ? said.words.every((word) => pairOf(sound, word))
    : sound.drillSentences.includes(said.sentence);
}

function pairOf(sound: WeakSoundRecordDto, word: string) {
  return sound.pairs.find((pair) => pair.includes(word));
}

function toResult(words: CheckedWord[], tipAr: string | null): SoundCheck {
  const right = words.filter((word) => word.right).length;
  return { ok: true, data: { words, tipAr, score: Math.round((right / words.length) * 100) } };
}

async function checkWords(
  userId: string,
  sound: WeakSoundRecordDto,
  words: string[],
  audio: AiAttachment,
): Promise<SoundCheck> {
  // Sorted, so the order of a pair does not give the answer away.
  const options = words.map((word) => [...(pairOf(sound, word) ?? [word])].sort());
  const answer = await askAi({
    task: "sound_check",
    userId,
    prompt: [
      `An English learner reads ${words.length} separate words aloud, one after the other.`,
      "For each position, pick the word whose sounds match what you really hear in the recording.",
      "Judge only the sounds. Do not pick the more common word, or the one the learner probably meant.",
      `If the learner repeats a word, use the last try. Pick "${UNCLEAR}" when you cannot tell.`,
      "Set spoke to false when nobody says any words in the recording.",
      "",
      ...options.map((pair, i) => `${i + 1}. ${pair.join(" | ")}`),
    ].join("\n"),
    attachment: audio,
    shape: z.object({
      spoke: z.boolean(),
      heard: z
        .array(z.enum([UNCLEAR, ...new Set(options.flat())]))
        .length(words.length)
        // A word from another position means the answer is out of step with the list.
        .refine((heard) => heard.every((word, i) => word === UNCLEAR || options[i].includes(word))),
    }),
    temperature: 0,
    uncached: true,
  });
  if (!answer.ok) return answer;

  const { spoke, heard } = answer.data;
  if (!spoke) return { ok: false, reason: "silent" };
  if (heard.every((word) => word === UNCLEAR)) return { ok: false, reason: "unclear" };
  return toResult(
    words.map((word, i) => ({
      word,
      right: heard[i] === word,
      heardAs: heard[i] === word || heard[i] === UNCLEAR ? null : heard[i],
    })),
    null,
  );
}

const plain = (text: string) => ` ${text.toLowerCase().replace(/[^a-z']+/g, " ").trim()} `;

/** How many times `sentence` says `word`; both are `plain`. */
const countIn = (sentence: string, word: string) =>
  word.trim() === "" ? 0 : [...sentence].filter((_, i) => sentence.startsWith(word, i)).length;

async function checkSentence(
  userId: string,
  sound: WeakSoundRecordDto,
  sentence: string,
  audio: AiAttachment,
): Promise<SoundCheck> {
  const inSentence = ({ word }: { word: string }) => countIn(plain(sentence), plain(word)) > 0;
  const answer = await askAi({
    task: "sound_check",
    userId,
    context: "speaking",
    prompt: [
      `An English learner reads this sentence aloud: "${sentence}"`,
      `They are practicing one thing only: ${sound.label}.`,
      "Take up to 5 words (or short linked phrases) from the sentence that need it, spelled as in the sentence.",
      "For each one, first write heardAs: how it really sounded in the recording, in simple English letters. Then set right.",
      "Do not assume a word was right because you know the sentence. Ignore every other mistake, and a normal accent.",
      "tipAr: one short, practical sentence in Egyptian Arabic about the weakest word, or short praise when all are right.",
      "Set spoke to false when nobody reads the sentence in the recording.",
    ].join("\n"),
    attachment: audio,
    shape: z
      .object({
        spoke: z.boolean(),
        words: z.array(z.object({ word: z.string().trim(), heardAs: z.string().trim(), right: z.boolean() })).max(8),
        tipAr: z.string().trim(),
      })
      .refine(({ spoke, words }) => !spoke || words.some(inSentence), "No word of the sentence was judged."),
    temperature: 0,
    uncached: true,
  });
  if (!answer.ok) return answer;

  const { spoke, words, tipAr } = answer.data;
  if (!spoke) return { ok: false, reason: "silent" };
  // The AI can list one word twice, which would count its mistake twice.
  const judged = words.filter(({ word }, i) => {
    const before = words.slice(0, i).filter((other) => plain(other.word) === plain(word)).length;
    return before < countIn(plain(sentence), plain(word));
  });
  return toResult(
    judged.map(({ word, heardAs, right }) => ({
      word,
      right,
      heardAs: right || plain(heardAs) === plain(word) ? null : heardAs || null,
    })),
    tipAr || null,
  );
}

/** Listens to one recording of `said`, which must be a drill of `sound`. Saves nothing. */
export async function checkSound(
  userId: string,
  sound: WeakSoundRecordDto,
  said: SayPrompt,
  audio: AiAttachment,
): Promise<SoundCheck> {
  return said.kind === "words"
    ? checkWords(userId, sound, said.words, audio)
    : checkSentence(userId, sound, said.sentence, audio);
}
