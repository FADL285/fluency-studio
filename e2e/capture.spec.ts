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
  // Without the https it is still a link, and text with dots or slashes is still text.
  for (const [typed, expected] of [
    ["youtu.be/abc", { url: "https://youtu.be/abc", sourceType: "youtube" }],
    ["e.g.", { text: "e.g.", sourceType: "manual" }],
    ["and/or", { text: "and/or", sourceType: "manual" }],
    ["a.m./p.m.", { text: "a.m./p.m.", sourceType: "manual" }],
    ["docs.example.com:8443/a?b=1", { url: "https://docs.example.com:8443/a?b=1", sourceType: "article" }],
    ["B.Sc/M.Sc", { text: "B.Sc/M.Sc", sourceType: "manual" }],
    ["docs.example.com?b=1", { url: "https://docs.example.com?b=1", sourceType: "article" }],
    ["Node.js/React", { text: "Node.js/React", sourceType: "manual" }],
  ] as const) {
    await field.fill(typed);
    await field.press("Enter");
    await expect.poll(() => sent).toEqual(expected);
    await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  }
});

test("a cancelled sheet forgets its folded fields, and a wrong link is named", async ({ page }) => {
  let sent: unknown;
  await page.route("**/api/capture", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ status: 500, json: { error: "Stopped by the test" } });
  });
  await page.goto("/learn");
  await page.waitForLoadState("networkidle");
  const add = page.getByRole("button", { name: "Add a word" }).filter({ visible: true });
  const sheet = page.getByRole("dialog");
  const field = sheet.getByLabel("Word, idiom, or sentence");
  const more = sheet.getByText("Add a sentence or link");

  await add.click();
  await more.click();
  await sheet.getByLabel("Where you saw it").fill("An old sentence.");
  await sheet.getByLabel("Link").fill("someone@example.com");
  await more.click();
  await field.fill("cut corners");
  await field.press("Enter");
  await expect(sheet.getByRole("alert")).toContainText("That link doesn't look right");
  expect(sent).toBeUndefined();

  // Closed by a slip: nothing is lost, and the folded fields show what they hold.
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await add.click();
  await expect(field).toHaveValue("cut corners");
  await expect(sheet.getByLabel("Link")).toBeVisible();
  await field.fill("example.com/another");
  await field.press("Enter");
  await expect(sheet.getByRole("alert")).toContainText("two links");
  expect(sent).toBeUndefined();
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await expect(sheet).toBeHidden();

  await add.click();
  await field.fill("cut corners");
  await field.press("Enter");
  await expect(sheet.getByRole("alert")).toHaveText("Stopped by the test");
  expect(sent).toEqual({ text: "cut corners", sourceType: "manual" });

  // People leave out the https.
  await more.click();
  await sheet.getByLabel("Link").fill("youtu.be/abc");
  await field.press("Enter");
  await expect.poll(() => sent).toEqual({ text: "cut corners", url: "https://youtu.be/abc", sourceType: "youtube" });
});

test("a saved link is found by its address and opens from the word list", async ({ page }, testInfo) => {
  const id = `${testInfo.project.name}${Date.now().toString(36)}`;
  const url = `https://articles.example.com/${id}`;
  await page.goto("/learn");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Add a word" }).filter({ visible: true }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Word, idiom, or sentence").fill(url);
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();

  await page.goto("/vault?tab=vocab");
  await page.waitForLoadState("networkidle");
  const link = page.getByRole("main").getByRole("link", { name: `articles.example.com/${id}` });
  const cards = page.getByRole("main").getByRole("button", { name: /^Edit / });
  const search = page.getByRole("searchbox", { name: "Search vocabulary vault" });
  await search.fill("no such address");
  await expect(cards).toHaveCount(0);
  await search.fill(id);
  await expect(cards).toHaveCount(1);
  await expect(link).toHaveAttribute("href", url);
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
  // Enter does nothing by itself while Save is off, so send the form the way a fast second Enter does.
  await sheet.locator("form").evaluate((form) => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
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
