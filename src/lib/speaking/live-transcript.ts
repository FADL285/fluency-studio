import type { LiveServerContent } from "@google/genai";

/**
 * The words of one speaker's turn in a Live call, put together from Gemini's pieces.
 *
 * Finished pieces carry their own spaces and can stop in the middle of a word, so they are joined
 * as they come. An interim piece is only a guess at what comes next: each one replaces the last,
 * and the finished text replaces them all. Adding guesses up would make the learner repeat words
 * they said once, and be corrected for it.
 */
export class LiveTranscript {
  private finished = "";
  private guess = "";

  addFinished(piece: string): void {
    const startsSentence = /[.!?]$/.test(this.finished) && /^[\p{Lu}\p{Lo}]/u.test(piece);
    this.finished += startsSentence ? ` ${piece}` : piece;
    this.guess = "";
  }

  setGuess(guess: string): void {
    this.guess = guess;
  }

  get text(): string {
    return `${this.finished} ${this.guess}`.replace(/\s+/g, " ").trim();
  }

  clear(): void {
    this.finished = "";
    this.guess = "";
  }
}

/** Adds what the learner said in this message to `transcript`. Returns whether anything was new. */
export function hearLearner(
  transcript: LiveTranscript,
  content: Pick<LiveServerContent, "inputTranscription" | "interimInputTranscription">,
): boolean {
  const finished = content.inputTranscription?.text;
  const guess = content.interimInputTranscription?.text;
  if (finished) transcript.addFinished(finished);
  if (guess) transcript.setGuess(guess);
  return Boolean(finished || guess);
}
