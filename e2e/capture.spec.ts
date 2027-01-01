import { expect, test } from "@playwright/test";

test("a captured phrase is saved and shows up in the vault", async ({ page }, testInfo) => {
  // A fresh phrase per attempt, so a retry or a second run against the same server
  // (E2E_BASE_URL) is a new capture and not deduplicated.
  const base = testInfo.project.name === "mobile" ? "touch base" : "circle back";
  const term = `${base} ${Date.now().toString(36)}`;
  const sentence = `Let's ${term} after the stand-up tomorrow.`;

  await page.goto("/capture");
  await page.getByPlaceholder(/cut to the chase/).fill(term);
  await page.getByPlaceholder(/Paste the exact sentence/).fill(sentence);
  await page.getByRole("button", { name: "Capture & Schedule FSRS" }).click();

  await expect(page.getByText("Saved to Vault")).toBeVisible();
  await expect(
    page.getByRole("main").getByText(`Saved "${term}" to your vault`),
  ).toBeVisible();

  await page.goto("/vault?tab=vocab");
  await page.waitForLoadState("networkidle");
  await page.getByRole("searchbox", { name: "Search vocabulary vault" }).fill(term);
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: term, exact: true })).toBeVisible();
  await expect(main.getByText(sentence).first()).toBeVisible();
});

test("a word is added from any page with one field", async ({ page }, testInfo) => {
  const term = `cut corners ${testInfo.project.name} ${Date.now().toString(36)}`;
  await page.goto("/learn");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Add a word" }).filter({ visible: true }).click();
  const sheet = page.getByRole("dialog");
  const field = sheet.getByLabel("Word, idiom, or sentence");
  await expect(field).toBeFocused();
  await expect(sheet.getByLabel("Link")).toBeHidden();
  await expect(sheet.getByRole("button", { name: "Save" })).toBeInViewport({ ratio: 1 });
  await field.fill(term);
  await field.press("Enter");
  await expect(sheet).toBeHidden();
  await expect(page.getByText(`Saved "${term}"`)).toBeVisible();
});

test("a link pasted in the word field is sent as a link", async ({ page }) => {
  let sent: unknown;
  await page.route("**/api/capture", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ status: 500, json: { error: "Stopped by the test" } });
  });
  await page.goto("/learn");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Add a word" }).filter({ visible: true }).click();
  const field = page.getByRole("dialog").getByLabel("Word, idiom, or sentence");
  await field.fill("https://youtu.be/GiI3wjFWSXQ");
  await field.press("Enter");
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("Stopped by the test");
  expect(sent).toEqual({ url: "https://youtu.be/GiI3wjFWSXQ", sourceType: "youtube" });
});

test("pressing Enter twice saves the word once", async ({ page }) => {
  let requests = 0;
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/capture", async (route) => {
    requests += 1;
    await held;
    await route.fulfill({ status: 500, json: { error: "Stopped by the test" } });
  });
  await page.goto("/learn");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Add a word" }).filter({ visible: true }).click();
  const sheet = page.getByRole("dialog");
  const field = sheet.getByLabel("Word, idiom, or sentence");
  await field.fill("cut corners");
  await field.press("Enter");
  await expect(sheet.getByRole("button", { name: "Saving…" })).toBeVisible();
  await field.press("Enter");
  answer();
  await expect(sheet.getByRole("alert")).toHaveText("Stopped by the test");
  expect(requests).toBe(1);
});

test("the theme is switched from the account menu", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
});
