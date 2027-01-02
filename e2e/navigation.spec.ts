import { expect, test } from "@playwright/test";

const pages = [
  { path: "/", heading: /Good (morning|afternoon|evening)/ },
  { path: "/learn", heading: "Learn" },
  { path: "/vault", heading: "Review" },
  { path: "/capture", heading: "Capture English in Context" },
  { path: "/progress", heading: "Progress" },
  { path: "/settings", heading: /^Settings/ },
];

test.describe("pages", () => {
  for (const { path, heading } of pages) {
    test(`${path} loads without CSP violations`, async ({ page }) => {
      const violations: string[] = [];
      page.on("console", (message) => {
        if (/Content Security Policy|Refused to (load|execute|connect)/i.test(message.text())) {
          violations.push(message.text());
        }
      });

      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
      expect(response?.headers()["content-security-policy"]).toContain("'strict-dynamic'");
      await page.waitForLoadState("networkidle");
      expect(violations).toEqual([]);
    });
  }

  test("the main navigation reaches each tab", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation").filter({ visible: true }).first();
    await nav.getByRole("link", { name: /^Review/ }).click();
    await expect(page).toHaveURL(/\/vault$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Review");
    // On a phone a review fills the screen: closing it brings the navigation back.
    const close = page.getByRole("button", { name: "Close review" });
    await expect(close.or(nav).first()).toBeVisible();
    if (await close.isVisible()) await close.click();
    await nav.getByRole("link", { name: /^Learn/ }).click();
    await expect(page).toHaveURL(/\/learn$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Learn");
  });

  test("an unknown page answers 404", async ({ page }) => {
    const response = await page.goto("/no-such-page");
    expect(response?.status()).toBe(404);
  });
});
