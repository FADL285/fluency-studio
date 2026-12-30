import { expect, test } from "@playwright/test";
import { callTool } from "./mcp";

test("a lesson's new words and rules are taught before they are asked", async ({ page }) => {
  const { lesson } = await callTool(page, "add_lesson", {
    courseTitle: "Teaching first",
    createCourse: true,
    lessonTitle: "Giving advice",
    words: [{ term: "sleep on it", meaningAr: "يفكر فيها لبكرة", exampleEn: "Let me sleep on it." }],
    grammar: [
      {
        title: "Should and shouldn't (Advice)",
        explanationAr: "بنستخدم should للنصيحة.",
        examples: ["You should see a doctor.", "You shouldn't work so late."],
      },
    ],
  });
  await page.goto(`/vault?lessonId=${lesson.id}`);

  const next = page.getByRole("button", { name: /^Got it, ask me later/ });
  const word = page.getByRole("group", { name: "New word" });
  await expect(word.getByText("يفكر فيها لبكرة")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Good/ })).toHaveCount(0);
  await expect(next).toBeInViewport({ ratio: 1 });
  await next.click();

  const rule = page.getByRole("group", { name: "New rule" });
  await expect(rule).toBeFocused();
  await expect(rule.getByText("بنستخدم should للنصيحة.")).toBeVisible();
  await page.keyboard.press("Space");

  // Now the questions, in the same order.
  await expect(page.getByText("0 / 2 in this session")).toBeVisible();
  await page.getByRole("button", { name: /^Show the meaning/ }).click();
  await page.getByRole("button", { name: /^Good/ }).click();
  await expect(page.getByText("Complete the sentence")).toBeVisible();
  await expect(page.getByText("should / shouldn't")).toBeVisible();
  await page.getByRole("button", { name: /^Show the rule/ }).click();
  await page.getByRole("button", { name: /^Good/ }).click();
  await expect(page.getByRole("heading", { name: "Session complete!" })).toBeVisible();
});

test("a double click finishes one lesson, not the next one too", async ({ page }) => {
  const { lesson } = await callTool(page, "add_lesson", {
    courseTitle: "Teaching first",
    createCourse: true,
    lessonTitle: "Two new words",
    words: [
      { term: "call it a day", meaningAr: "كفاية شغل النهارده", exampleEn: "Let's call it a day." },
      { term: "touch base", meaningAr: "نطمن على بعض", exampleEn: "Let's touch base on Monday." },
    ],
  });
  await page.goto(`/vault?lessonId=${lesson.id}`);
  await expect(page.getByText("كفاية شغل النهارده")).toBeVisible();
  await page.getByRole("button", { name: /^Got it, ask me later/ }).dblclick();
  await expect(page.getByRole("group", { name: "New word" }).getByText("نطمن على بعض")).toBeVisible();
});
