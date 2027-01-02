import { expect, test } from "@playwright/test";

// In order on one new account: each test goes on from where the one before it stopped.
test.describe.configure({ mode: "serial" });

test("a new learner finds their level, adds their first lesson's words and gets a review", async ({ page }) => {
  await page.goto("/");
  const today = page.getByRole("region", { name: "Today's path" });
  const first = today.getByRole("link", { name: /^Find your level/ });
  // The first request also starts the demo database, which takes a while on a busy machine.
  await expect(first).toHaveAttribute("aria-current", "step", { timeout: 20_000 });
  await expect(page.getByRole("region", { name: "Your progress" })).toHaveCount(0);

  await first.click();
  await page.getByRole("button", { name: /^Find my level/ }).click();
  await expect(page.getByRole("navigation", { name: "Primary" })).toBeHidden();
  for (const answer of ["is", "drink", "went", "better"]) {
    await page.getByRole("button", { name: answer, exact: true }).click();
  }
  // The arrow takes back the last answer.
  await expect(page.getByText("Question 5")).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByText("Question 4")).toBeVisible();
  await page.getByRole("button", { name: "better", exact: true }).click();

  await page.getByRole("button", { name: "I don't know" }).click();
  await page.getByRole("button", { name: "I don't know" }).click();
  await expect(page.getByRole("heading", { name: "Your level: A2" })).toBeVisible();
  await page.getByRole("link", { name: "Start the lesson" }).click();
  await expect(page).toHaveURL(/\/learn\/gen-a2-1$/);

  await page.getByRole("button", { name: /^Add all \d+ words/ }).click();
  await expect(page.getByRole("link", { name: "Review these words" })).toBeVisible();

  await page.goto("/");
  await expect(today.getByRole("link", { name: /^Review \d+ cards/ })).toHaveAttribute("aria-current", "step");
  await expect(today.getByText("Start here")).toBeVisible();

  await page.goto("/learn");
  await expect(page.getByRole("tab", { name: /Path/ })).toHaveAttribute("aria-selected", "true");
});

test("the path opens on the learner's level", async ({ page }) => {
  await page.goto("/learn?tab=path");
  await expect(page.getByRole("button", { name: /^A2/ })).toHaveAttribute("aria-pressed", "true");
});

test("a level that could not be saved can be tried again", async ({ page }) => {
  await page.goto("/start");
  await page.route("**/api/profile", (route) => route.abort());
  await page.getByRole("button", { name: /^I know my level/ }).click();
  await page.getByRole("button", { name: /^B1/ }).click();
  await expect(page.getByText("Your level wasn't saved.")).toBeVisible();
  await page.unroute("**/api/profile");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("link", { name: "Start the lesson" })).toHaveAttribute("href", "/learn/gen-b1-1");
});

test("adding a lesson's words again does not count as looking them up", async ({ page }) => {
  const word = { term: "keepsake", primaryMeaningAr: "تذكار", repeatable: true };
  const first = await (await page.request.post("/api/vocab", { data: word })).json();
  const again = await (await page.request.post("/api/vocab", { data: word })).json();
  expect(again.item.id).toBe(first.item.id);
  expect(again.item.lookupStruggleCount).toBe(0);
});
