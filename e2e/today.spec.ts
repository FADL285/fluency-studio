import { expect, test } from "@playwright/test";
import { callTool } from "./mcp";

test.describe("today's path", () => {
  test("goes from the lesson to its cards, then to speaking about it twice", async ({ page }) => {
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

    await path.getByRole("link", { name: /^Speak with the lesson's words Talk twice/ }).click();
    await expect(page).toHaveURL(/\/speak/);
    await expect(page.getByText("Try to use these words")).toBeVisible();
    await expect(page.getByText(words[0].term, { exact: true })).toBeInViewport();

    const talk = {
      topic: "Risk at work",
      spoken: true,
      durationMinutes: 5,
      summaryAr: "كلامك واضح.",
      estimatedBand: 6,
      cefrEstimate: "B1",
    };
    await callTool(page, "save_speaking_session", {
      ...talk,
      transcript: "Coach: How do you lower risk?\nUser: I am agree to test more.",
      corrections: [
        { userSentence: "I am agree to test more.", correctedSentence: "I agree to test more.", explanationAr: "agree فعل لوحده." },
      ],
    });
    await page.goto("/");
    await path.getByRole("link", { name: /^Say it again, better 1 of 2 done/ }).click();
    const secondTime = page.getByRole("region", { name: "Second time" });
    await expect(secondTime.getByText("I agree to test more.")).toBeInViewport();

    await callTool(page, "save_speaking_session", {
      ...talk,
      transcript: "Coach: So, how do you lower risk?\nUser: I agree to test more.",
      corrections: [],
    });
    await page.goto("/");
    await expect(path.getByRole("link", { name: /^Speak with the lesson's words Done/ })).toBeVisible();
  });
});

test("opening Today again keeps the page the server sent", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening), (?!there)/ })).toBeVisible();
  await page.waitForLoadState("networkidle");
  // The copy of the data on this device is saved a moment after it arrives.
  await page.waitForTimeout(1_500);

  // Slow enough for that copy to be back before the page itself is ready, as on a phone.
  const devtools = await context.newCDPSession(page);
  await devtools.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  for (let visit = 0; visit < 2; visit += 1) {
    await page.reload();
    await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening), (?!there)/ })).toBeVisible();
  }
  expect(errors).toEqual([]);
});
