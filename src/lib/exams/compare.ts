import type { ExamQuestion, OldMistakeStatus, RetakeAnswer } from "@/lib/exams/schemas";

const plain = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, " ").trim()} `;

/** What can be told without the AI: only a mistake or its correction said word for word. */
export function compareByText({ mistakes }: ExamQuestion, answer: string): OldMistakeStatus[] {
  return mistakes.map(({ userSentence, correctedSentence }) => {
    // The longer sentence first, then the other in what is left: "I am agree" also holds "I am".
    const inOrder: [string, OldMistakeStatus][] = [
      [correctedSentence, "fixed"],
      [userSentence, "repeated"],
    ];
    inOrder.sort(([a], [b]) => b.length - a.length);
    let rest = plain(answer);
    const found = inOrder.flatMap(([sentence, status]) => {
      const words = plain(sentence);
      if (!words.trim() || !rest.includes(words)) return [];
      // One at a time: said twice in a row, both share the space between them.
      while (rest.includes(words)) rest = rest.replace(words, " | ");
      return [status];
    });
    // Said right once and wrong once is still a mistake.
    return found.includes("repeated") ? "repeated" : (found[0] ?? "not_used");
  });
}

/** One status for each old mistake, whatever the answer brought. */
export function alignOldMistakes(question: ExamQuestion, statuses: OldMistakeStatus[]): OldMistakeStatus[] {
  return question.mistakes.map((_, i) => statuses[i] ?? "not_used");
}

export function countFixed(answers: RetakeAnswer[]): number {
  return answers.reduce((sum, { oldMistakes }) => sum + oldMistakes.filter((status) => status === "fixed").length, 0);
}
