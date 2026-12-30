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

    // Courses take turns, and other tests add their own: ask whose turn it is.
    const { lesson } = await callTool(page, "get_today_plan", {});
    const { words } = await callTool(page, "get_lesson", { lessonId: lesson.id });

    await page.goto("/");
    const path = page.getByRole("region", { name: "Today's path" });
    // The quiz link can name the same lesson, but the lesson comes first.
    await expect(path.getByRole("link", { name: lesson.title }).first()).not.toHaveAccessibleName(/^Quiz:/);
    await expect(path.getByRole("link", { name: /^Review \d+ cards/ })).toHaveAttribute("aria-current", "step");

    await path.getByRole("link", { name: /^Speak with the lesson's words Talk to the coach/ }).click();
    await expect(page).toHaveURL(/\/speak/);
    await expect(page.getByText("Try to use these words")).toBeVisible();
    await expect(page.getByText(words[0].term, { exact: true })).toBeInViewport();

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
