import { expect, test, type Page } from "@playwright/test";
import { toNextQuestion } from "./review-page";

/** Reads "N / M in this session" from the review player. */
async function reviewedCount(page: Page): Promise<number> {
  const text = await page.getByText(/^\d+ \/ \d+ in this session$/).textContent();
  return Number(text?.split("/")[0]?.trim());
}

/** Opens the review page once its card requests have settled. */
async function openReview(page: Page) {
  await page.goto("/vault");
  // The player may load its cards twice while the learner's id resolves; going offline
  // before both finish would test the empty-cache path instead of the queue.
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(/in this session$/)).toBeVisible();
  await toNextQuestion(page);
}

async function flipAndRate(page: Page, rating: "Again" | "Hard" | "Good" | "Easy") {
  await toNextQuestion(page);
  await page.getByRole("button", { name: /^Flip/ }).first().click();
  await page.getByRole("button", { name: new RegExp(`^${rating}`) }).click();
}

test.describe("flashcard review", () => {
  test("rating a card moves the session forward", async ({ page }) => {
    await openReview(page);
    const before = await reviewedCount(page);

    await flipAndRate(page, "Good");

    await expect.poll(() => reviewedCount(page)).toBe(before + 1);
  });

  test("a forgotten card comes back before the session ends", async ({ page }) => {
    await openReview(page);
    const before = await reviewedCount(page);

    await flipAndRate(page, "Again");
    expect(await reviewedCount(page)).toBe(before);
    // Four cards come in between. A new card's lesson is one of them, so there can be fewer ratings.
    const secondTry = page.getByText("One more try");
    await toNextQuestion(page);
    for (let turn = 0; turn < 4 && !(await secondTry.isVisible()); turn += 1) {
      await flipAndRate(page, "Good");
      await expect.poll(() => reviewedCount(page)).toBe(before + turn + 1);
      await toNextQuestion(page);
    }
    await expect(secondTry).toBeVisible();
  });

  test("the keyboard keeps its place from the card to its answer to the next card", async ({ page }) => {
    await openReview(page);
    const before = await reviewedCount(page);
    await page.keyboard.press("Space");
    await expect(page.getByRole("group", { name: "Answer" })).toBeFocused();
    await page.keyboard.press("3");
    await expect.poll(() => reviewedCount(page)).toBe(before + 1);
    await expect(page.getByRole("group", { name: /^(Card|New word|New rule)$/ })).toBeFocused();
    await toNextQuestion(page);
    await page.keyboard.press("Space");
    await expect(page.getByRole("group", { name: "Answer" })).toBeFocused();
  });

  test("the rating buttons are on screen without scrolling", async ({ page }) => {
    await openReview(page);
    await page.getByRole("button", { name: /^Flip/ }).first().click();
    await expect(page.getByRole("button", { name: /^Again/ })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: /^Easy/ })).toBeInViewport({ ratio: 1 });
  });

  test("a review made offline is queued, then synced when the connection returns", async ({
    page,
    context,
  }) => {
    await openReview(page);

    await context.setOffline(true);
    await flipAndRate(page, "Good");
    await expect(page.getByText(/Offline · 1 Queued/)).toBeVisible();
    await expect(page.getByText(/Saved to offline queue/)).toBeVisible();

    await context.setOffline(false);
    await expect(page.getByText("Synced 1 offline review.")).toBeVisible();
    await expect(page.getByText(/Queued/)).toHaveCount(0);
  });

  test("a review the server failed to save is sent when the page opens again", async ({ page }) => {
    await openReview(page);
    await page.route("**/api/fsrs/review", (route) => route.fulfill({ status: 500 }));
    await flipAndRate(page, "Good");
    await expect(page.getByText(/Online · 1 Pending Sync/)).toBeVisible();

    await page.reload();
    await expect(page.getByText("Synced 1 offline review.")).toBeVisible();
    await expect(page.getByText(/Pending Sync/)).toHaveCount(0);
  });

  test("a word saved elsewhere during a review keeps the learner's place", async ({ page }) => {
    await openReview(page);
    await flipAndRate(page, "Good");
    await expect.poll(() => reviewedCount(page)).toBe(1);

    const reloaded = page.waitForResponse((response) => response.url().includes("/api/fsrs/cards"));
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("fluency:vocab-updated")));
    await reloaded;
    expect(await reviewedCount(page)).toBe(1);
  });

  test("on a phone a review fills the screen and keeps its place when closed", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "Wider screens keep the navigation beside the card");
    await openReview(page);
    const nav = page.getByRole("navigation", { name: "Primary" }).filter({ visible: true });
    await expect(nav).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Words" })).toBeHidden();
    // The card takes the room: its button sits at the bottom of the screen, by the thumb.
    const flipButton = (await page.getByRole("button", { name: /^Show the / }).boundingBox())!;
    const screen = page.viewportSize()!;
    expect(flipButton.y + flipButton.height).toBeLessThanOrEqual(screen.height);
    expect(flipButton.y + flipButton.height).toBeGreaterThan(screen.height - 80);
    await flipAndRate(page, "Good");
    await expect.poll(() => reviewedCount(page)).toBe(1);
    await toNextQuestion(page);
    const card = page.getByRole("group", { name: "Card", exact: true });
    const question = await card.innerText();

    await page.getByRole("button", { name: "Close review" }).click();
    await expect(card).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Continue review" })).toBeFocused();
    await expect(nav).toHaveCount(1);
    await expect(page.getByRole("tab", { name: "Words" })).toBeVisible();
    // The card is out of sight, so its keys must not reach it. Space on Continue would press it.
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press("Space");
    await page.getByRole("tab", { name: "Words" }).click();
    await expect(page.getByRole("searchbox", { name: "Search vocabulary vault" })).toBeVisible();
    await page.getByRole("tab", { name: "Today" }).click();
    await page.getByRole("button", { name: "Continue review" }).click();
    expect(await reviewedCount(page)).toBe(1);
    await expect(card).toBeFocused();
    expect(await card.innerText()).toBe(question);
    await expect(page.getByRole("group", { name: "Answer" })).toHaveCount(0);
  });

  test("closing while the last card is being saved leaves nothing to continue", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "Only phones have the close button");
    await page.route("**/api/fsrs/cards*", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({ response, json: { ...body, dueCards: body.dueCards.slice(0, 1) } });
    });
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/api/fsrs/review", async (route) => {
      await held;
      await route.fulfill({ json: {} });
    });
    await openReview(page);
    await flipAndRate(page, "Good");
    await page.getByRole("button", { name: "Close review" }).click();
    await expect(page.getByRole("button", { name: "Continue review" })).toBeVisible();
    answer();
    await expect(page.getByRole("heading", { name: "Session complete!" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue review" })).toHaveCount(0);
  });

  test("opening another tab takes the card away and keeps its place", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "Phones hide the tabs during a review");
    await openReview(page);
    await page.getByRole("button", { name: /^Show the / }).click();
    const answers = page.getByRole("group", { name: "Answer", includeHidden: true });
    await expect(answers).toHaveCount(1);
    const answer = await answers.innerText();
    await page.getByRole("tab", { name: "Words" }).click();
    // Gone, not only hidden: that is what stops its audio.
    await expect(answers).toHaveCount(0);
    await page.getByRole("tab", { name: "Today" }).click();
    await expect(page.getByRole("group", { name: "Answer" })).toBeVisible();
    expect(await answers.innerText()).toBe(answer);
  });
});
