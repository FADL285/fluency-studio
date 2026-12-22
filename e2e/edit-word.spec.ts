import { expect, test } from "@playwright/test";

test("a wrong explanation can be corrected from the vault", async ({ page }) => {
  await page.goto("/vault");
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "Words" }).click();

  const main = page.getByRole("main");
  await main.getByRole("button", { name: /^Edit / }).first().click();

  const fixed = `شرح متعدل ${Date.now().toString(36)}`;
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Explanation").fill(fixed);
  await sheet.getByRole("button", { name: "Save" }).click();

  await expect(sheet).toBeHidden();
  await expect(main.getByText(fixed)).toBeVisible();
});

test("correcting a word during review keeps the card open", async ({ page }) => {
  await page.goto("/vault");
  await page.waitForLoadState("networkidle");
  const main = page.getByRole("main");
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
