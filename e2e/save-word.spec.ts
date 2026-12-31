import { expect, test } from "@playwright/test";

test("a word added from a lesson counts at once, and is still marked after a reload", async ({ page }) => {
  await page.goto("/learn?tab=expressions");
  await page.locator('main a[href^="/learn/"]').first().click();
  const add = page.getByRole("button", { name: /^Add .+ to review$/ });
  await expect(add.first()).toBeVisible();
  const term = (await add.first().getAttribute("aria-label"))!.replace(/^Add (.+) to review$/, "$1");

  const refreshed = page.waitForResponse((response) => response.url().endsWith("/api/me"));
  await add.first().click();
  await refreshed;
  const saved = page.getByRole("button", { name: `${term} is in your review` });
  await expect(saved).toBeDisabled();

  // Adding it again would count as having looked it up again, so nothing can be added
  // before the list of saved words is here.
  await page.evaluate(() => indexedDB.databases().then((all) => all.forEach(({ name }) => indexedDB.deleteDatabase(name!))));
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/vocab/terms", async (route) => {
    await held;
    await route.continue();
  });
  await page.reload();
  await expect(page.getByRole("button", { name: `Add ${term} to review` })).toBeDisabled();
  answer();
  await expect(saved).toBeDisabled();
});
