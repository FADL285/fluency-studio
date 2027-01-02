import { expect, test, type Page } from "@playwright/test";

/** Goes from Today to Learn inside the app, so Back has a page to return to. */
async function openLearn(page: Page) {
  await page.goto("/");
  const nav = page.getByRole("navigation").filter({ visible: true }).first();
  await nav.getByRole("link", { name: /^Learn/ }).click();
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Learn");
}

const quickCapture = (page: Page) => page.getByRole("dialog", { name: /Save a phrase/ });

async function openQuickCapture(page: Page) {
  await page.getByRole("button", { name: /^(Quick capture|Add a word)$/ }).filter({ visible: true }).first().click();
  await expect(quickCapture(page)).toBeVisible();
}

// The browser's own Back button. page.goBack() waits for a page change that must not happen.
const pressBack = (page: Page) => page.evaluate(() => history.back());

test("Back closes the open sheet first, then leaves the page", async ({ page }) => {
  await openLearn(page);
  await openQuickCapture(page);

  await pressBack(page);
  await expect(quickCapture(page)).toBeHidden();
  await expect(page).toHaveURL(/\/learn$/);

  await page.getByRole("heading", { level: 1 }).click();
  await pressBack(page);
  await expect(page).toHaveURL(/\/$/);
  await expect(quickCapture(page)).toBeHidden();
});

test("a sheet closed by its own button leaves no extra Back step", async ({ page }) => {
  await openLearn(page);
  const entries = await page.evaluate(() => history.length);
  await openQuickCapture(page);
  await quickCapture(page).getByRole("button", { name: "Cancel" }).click();
  await expect(quickCapture(page)).toBeHidden();
  expect(await page.evaluate(() => history.length)).toBe(entries);

  await pressBack(page);
  await expect(page).toHaveURL(/\/$/);
});

test("a link inside a sheet still opens its page", async ({ page }) => {
  await openLearn(page);
  await openQuickCapture(page);
  await quickCapture(page).getByRole("link", { name: /Import a lesson/ }).click();
  await expect(page).toHaveURL(/\/import$/);
  await expect(quickCapture(page)).toBeHidden();

  await pressBack(page);
  await expect(page).toHaveURL(/\/learn$/);
});

test("Android's back request closes the sheet, each time it is opened", async ({ page }) => {
  // Android sends Back to the newest CloseWatcher. A desktop browser has no such button, so
  // the test sends that request itself.
  await page.addInitScript(() => {
    const w = window as unknown as { CloseWatcher: new () => { requestClose(): void }; androidBack: () => void };
    const Real = w.CloseWatcher;
    let newest: { requestClose(): void } | undefined;
    w.CloseWatcher = class extends Real {
      constructor() {
        super();
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        newest = this;
      }
    };
    w.androidBack = () => newest?.requestClose();
  });
  await openLearn(page);
  for (let round = 0; round < 2; round++) {
    await openQuickCapture(page);
    await page.evaluate(() => (window as unknown as { androidBack: () => void }).androidBack());
    await expect(quickCapture(page)).toBeHidden();
    await expect(page).toHaveURL(/\/learn$/);
  }
});

test("Back closes the account menu", async ({ page }) => {
  await openLearn(page);
  const trigger = page.getByRole("button", { name: "Account menu" });
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await pressBack(page);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL(/\/learn$/);
});
