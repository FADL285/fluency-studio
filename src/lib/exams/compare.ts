import type { ExamQuestion, OldMistakeStatus, RetakeAnswer } from "@/lib/exams/schemas";

const plain = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, " ").trim()} `;
const says = (answer: string, sentence: string) => plain(sentence).trim() !== "" && plain(answer).includes(plain(sentence));

/** What can be told without the AI: only a mistake or its correction said word for word. */
export function compareByText({ mistakes }: ExamQuestion, answer: string): OldMistakeStatus[] {
  return mistakes.map(({ userSentence, correctedSentence }) => {
    // The longer sentence first: "I am agree" also holds "I am".
    const inOrder: [string, OldMistakeStatus][] = [
      [correctedSentence, "fixed"],
      [userSentence, "repeated"],
    ];
    inOrder.sort(([a], [b]) => b.length - a.length);
    return inOrder.find(([sentence]) => says(answer, sentence))?.[1] ?? "not_used";
  });
}

/** One status for each old mistake, whatever the answer brought. */
export function alignOldMistakes(question: ExamQuestion, statuses: OldMistakeStatus[]): OldMistakeStatus[] {
  return question.mistakes.map((_, i) => statuses[i] ?? "not_used");
}

export function countFixed(answers: RetakeAnswer[]): number {
  return answers.reduce((sum, { oldMistakes }) => sum + oldMistakes.filter((status) => status === "fixed").length, 0);
}
