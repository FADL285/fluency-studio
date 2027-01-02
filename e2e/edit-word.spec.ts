import { expect, test } from "@playwright/test";
import { toNextQuestion } from "./review-page";

test("a wrong explanation can be corrected from the vault", async ({ page }) => {
  await page.goto("/vault?tab=vocab");
  await page.waitForLoadState("networkidle");

  const main = page.getByRole("main");
  await main.getByRole("heading", { level: 3 }).first().getByRole("button").click();
  await main.getByRole("button", { name: /^Edit / }).click();

  const fixed = `شرح متعدل ${Date.now().toString(36)}`;
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Explanation").fill(fixed);
  let sendSave = () => {};
  const held = new Promise<void>((resolve) => (sendSave = resolve));
  await page.route("**/api/vocab/*", async (route) => {
    await held;
    await route.continue();
  });
  await sheet.getByRole("button", { name: "Save" }).click();
  // Text typed during the save would be lost when the sheet closes.
  await expect(sheet.getByLabel("Explanation")).toBeDisabled();
  sendSave();

  await expect(sheet).toBeHidden();
  await expect(main.getByText(fixed)).toBeVisible();
});

test("correcting a word during review keeps the card open", async ({ page }) => {
  await page.goto("/vault");
  await page.waitForLoadState("networkidle");
  const main = page.getByRole("main");
  await toNextQuestion(page);
  await page.keyboard.press("Space");
  await main.getByRole("button", { name: /^Edit / }).click();

  // Digits rate a card, so typing one here must not.
  const fixed = `معنى متعدل 1 ${Date.now().toString(36)}`;
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("textbox", { name: /^Meaning/ }).fill("");
  await sheet.getByRole("textbox", { name: /^Meaning/ }).pressSequentially(fixed);
  await sheet.getByRole("button", { name: "Save" }).click();

  await expect(sheet).toBeHidden();
  await expect(main.getByText(fixed).first()).toBeVisible();
});
