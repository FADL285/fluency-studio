import { expect, type Page } from "@playwright/test";

/** Reads the lessons of new cards until a question is on screen. */
export async function toNextQuestion(page: Page) {
  const gotIt = page.getByRole("button", { name: /^Got it, ask me later/ });
  const flip = page.getByRole("button", { name: /^Flip/ }).first();
  await expect(gotIt.or(flip).first()).toBeVisible();
  while (await gotIt.isVisible()) await gotIt.click();
}
