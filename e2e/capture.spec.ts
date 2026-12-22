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

  await page.goto("/vault");
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "Words" }).click();
  await page.getByRole("searchbox", { name: "Search vocabulary vault" }).fill(term);
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: term, exact: true })).toBeVisible();
  await expect(main.getByText(sentence).first()).toBeVisible();
});
