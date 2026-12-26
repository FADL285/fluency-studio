import { expect, type Page } from "@playwright/test";

interface QuizKey {
  /** English word by word with its meaning. */
  words: Record<string, string>;
  /** The one sentence the quiz can ask to put in order. */
  sentence: string;
  /** Get the first question wrong. */
  missFirst: boolean;
}

/** Answers the lesson quiz on screen until its result shows. */
export async function takeQuiz(page: Page, { words, sentence, missFirst }: QuizKey) {
  const next = page.getByRole("button", { name: "Continue" });
  const check = page.getByRole("button", { name: "Check" });
  const result = page.getByRole("heading", { name: /right the first time$/ });
  let isWrong = missFirst;
  for (let turn = 0; turn < 20; turn += 1) {
    const question = page.getByRole("group", { name: /^(Write it in English|Pick the word|Complete the sentence|Put the words in order)$/ });
    await expect(question.or(result)).toBeVisible();
    if (await result.isVisible()) return;
    const text = (await question.textContent()) ?? "";
    const term = Object.keys(words).find((word) => text.includes(words[word]));
    if (text.startsWith("Put")) {
      const tiles = sentence.replace(/\.$/, "").split(" ");
      for (const word of isWrong ? tiles.toReversed() : tiles) {
        await page.getByRole("button", { name: word, exact: true }).click();
      }
      await check.click();
    } else if (text.startsWith("Write")) {
      await page.getByLabel("Your answer").fill(isWrong ? "something else" : term!);
      await check.click();
    } else {
      const options = page.getByRole("button", { name: new RegExp(`^(${Object.keys(words).join("|")})$`) });
      const right = page.getByRole("button", { name: term, exact: true });
      await (isWrong ? options.filter({ hasNotText: term }).first() : right).click();
    }
    await expect(page.getByText(isWrong ? /^Not quite/ : "Right", { exact: !isWrong })).toBeVisible();
    isWrong = false;
    await next.click();
  }
  throw new Error("The quiz did not end.");
}
