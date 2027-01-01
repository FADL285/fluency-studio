import { expect, test, type Page } from "@playwright/test";
import { toNextQuestion } from "./review-page";

/** Waits until the service worker controls the page, so navigations go through it. */
async function waitForServiceWorker(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (navigator.serviceWorker.controller) return;
    await new Promise<void>((resolve) =>
      navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), {
        once: true,
      }),
    );
  });
}

test.describe("offline", () => {
  test("pages opened before still open offline, and reviews keep working", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForServiceWorker(page);
    // Open the pages once while the service worker is in control, so it saves them.
    for (const path of ["/", "/vault"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
    }

    await context.setOffline(true);

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Good (morning|afternoon|evening)/);

    // The bottom navigation still works: the app falls back to the saved page.
    const nav = page.getByRole("navigation").filter({ visible: true }).first();
    await nav.getByRole("link", { name: /^Review/ }).click();
    await expect(page).toHaveURL(/\/vault$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Review");
    await expect(page.getByText("Saved offline copy")).toBeVisible();
    await toNextQuestion(page);
    await page.getByRole("button", { name: /^Flip/ }).first().click();
    await page.getByRole("button", { name: /^Good/ }).click();
    await expect(page.getByText(/Offline · 1 Queued/)).toBeVisible();

    await context.setOffline(false);
    await expect(page.getByText("Synced 1 offline review.")).toBeVisible();
  });

  test("a page reached only through the navigation still opens offline", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForServiceWorker(page);
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    const nav = page.getByRole("navigation").filter({ visible: true }).first();
    await nav.getByRole("link", { name: /^Review/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Review");
    await expect
      .poll(() => page.evaluate(async () => Boolean(await caches.match(`${location.origin}/vault`))))
      .toBe(true);
    await page.waitForLoadState("networkidle");

    await context.setOffline(true);
    const response = await page.goto("/vault");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Review");
    await toNextQuestion(page);
    await page.getByRole("button", { name: /^Flip/ }).first().click();
    await expect(page.getByRole("button", { name: /^Good/ })).toBeVisible();
  });

  test("a link that only changes the query still saves the page it leads to", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForServiceWorker(page);
    await page.goto("/vault?lessonId=any-lesson");
    await page.waitForLoadState("networkidle");

    await page.getByRole("link", { name: "Review everything" }).click();
    await expect(page).toHaveURL(/\/vault$/);
    await expect
      .poll(() => page.evaluate(async () => Boolean(await caches.match(`${location.origin}/vault`))))
      .toBe(true);

    await context.setOffline(true);
    const response = await page.goto("/vault");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Review");
  });

  test("a page left before the account is confirmed is still saved", async ({ page }) => {
    let confirm = () => {};
    const confirmed = new Promise<void>((resolve) => (confirm = resolve));
    await page.route("**/api/me*", async (route) => {
      await confirmed;
      await route.continue();
    });
    await page.goto("/");
    const nav = page.getByRole("navigation").filter({ visible: true }).first();
    await nav.getByRole("link", { name: /^Review/ }).click();
    await expect(page).toHaveURL(/\/vault$/);
    // Back, since a review on a phone hides the navigation.
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    confirm();
    await expect
      .poll(() => page.evaluate(async () => Boolean(await caches.match(`${location.origin}/vault`))))
      .toBe(true);
  });

  test("pages reached after starting without a connection are saved once it returns", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForServiceWorker(page);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await context.setOffline(true);
    await page.goto("/");
    // Let the profile request use up its retries.
    await page.waitForTimeout(4_000);
    await context.setOffline(false);

    const nav = page.getByRole("navigation").filter({ visible: true }).first();
    await nav.getByRole("link", { name: /^Review/ }).click();
    await expect(page).toHaveURL(/\/vault$/);
    await expect
      .poll(() => page.evaluate(async () => Boolean(await caches.match(`${location.origin}/vault`))))
      .toBe(true);
  });

  test("a page never opened on this device shows an offline notice", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForServiceWorker(page);
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await context.setOffline(true);
    const response = await page.goto("/media");
    expect(response?.status()).toBe(503);
    await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Open Review" })).toHaveAttribute("href", "/vault");
  });

  test("opening the sign-in page removes the saved pages", async ({ page }) => {
    await page.goto("/");
    await waitForServiceWorker(page);
    await page.goto("/vault");
    await page.waitForLoadState("networkidle");

    const savedVault = () =>
      page.evaluate(async () => {
        for (const name of await caches.keys()) {
          if (!name.startsWith("fluency-studio-pages")) continue;
          const cache = await caches.open(name);
          if (await cache.match(`${location.origin}/vault`)) return true;
        }
        return false;
      });
    await expect.poll(savedVault).toBe(true);

    await page.goto("/login");
    await expect.poll(savedVault).toBe(false);
  });
});
