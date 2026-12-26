import { expect, test } from "@playwright/test";
import { callTool } from "./mcp";

test.describe("today's path", () => {
  test("goes from the lesson to its cards, then to speaking with its words", async ({ page }) => {
    await callTool(page, "add_lesson", {
      courseTitle: "Business English",
      createCourse: true,
      lessonTitle: "Session 1: Talking about risk",
      words: [
        { term: "mitigate risk", meaningAr: "يقلل المخاطرة" },
        { term: "trade-off", meaningAr: "مفاضلة" },
      ],
    });

    await page.goto("/");
    const path = page.getByRole("region", { name: "Today's path" });
    await expect(path.getByRole("link", { name: /Session 1: Talking about risk/ })).toBeVisible();
    await expect(path.getByRole("link", { name: /^Review \d+ cards/ })).toHaveAttribute("aria-current", "step");

    await path.getByRole("link", { name: /^Speak with the lesson's words Talk to the coach/ }).click();
    await expect(page).toHaveURL(/\/speak/);
    await expect(page.getByText("Try to use these words")).toBeVisible();
    await expect(page.getByText("mitigate risk")).toBeInViewport();

    await callTool(page, "save_speaking_session", {
      topic: "Risk at work",
      spoken: true,
      durationMinutes: 5,
      transcript: "Coach: How do you mitigate risk?\nUser: I mitigate risk with tests.",
      summaryAr: "كلامك واضح.",
      estimatedBand: 6,
      cefrEstimate: "B1",
      corrections: [],
    });
    await page.goto("/");
    await expect(path.getByRole("link", { name: /^Speak with the lesson's words Done/ })).toBeVisible();
  });
});
