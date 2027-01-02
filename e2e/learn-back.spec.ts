import { expect, test } from "@playwright/test";

test("Back from a lesson returns to the same tab, level and place", async ({ page }) => {
  await page.goto("/learn");
  await page.getByRole("tab", { name: "Path" }).click();
  await page.getByRole("button", { name: /^B2,/ }).click();
  const last = page.locator('main a[href^="/learn/gen-b2"]').last();
  await last.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  await last.click();
  await expect(page).toHaveURL(/\/learn\/gen-b2/);
  await expect(page.getByRole("tab", { name: "Path" })).toHaveCount(0);

  await page.goBack();
  await expect(page.getByRole("tab", { name: "Path" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: /^B2,/ })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(before - 5);
});

test("settings open on Study, and keep the section on reload", async ({ page }) => {
  await page.goto("/settings#review-pace");
  await expect(page.getByRole("heading", { name: "Daily review pace" })).toBeInViewport();
  await page.getByRole("tab", { name: "Connections" }).click();
  await page.reload();
  await expect(page.getByRole("tab", { name: "Connections" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "AI apps" })).toBeVisible();
});
