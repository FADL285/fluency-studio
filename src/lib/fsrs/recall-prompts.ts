function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Replaces the exact term with a blank.
 * Returns null when the term isn't in the sentence, so a hint never leaks the answer.
 */
export function maskTermInSentence(sentence: string, term: string): string | null {
  const trimmed = term.trim();
  if (!trimmed) return null;
  // Exact term only. Guessing other forms from spelling (even a plain "-s") keeps blanking
  // unrelated words (hi/his, hat/hates, star/stared, sing/singed). When the sentence uses
  // another form, we return null and the card simply shows no context sentence.
  const pattern = new RegExp(`\\b${escapeRegExp(trimmed)}\\b`, "gi");
  if (!pattern.test(sentence)) return null;
  return sentence.replace(pattern, "_____");
}

/** "s _ _ _ _ (5 letters)" style hint: first letter, then one blank per letter. */
export function letterHint(term: string): string {
  const words = term.trim().split(/\s+/);
  return words
    .map((word) =>
      Array.from(word)
        .map((ch, idx) => (idx === 0 ? ch : /[\p{L}\p{N}]/u.test(ch) ? "_" : ch))
        .join(" "),
    )
    .join("   ");
}
