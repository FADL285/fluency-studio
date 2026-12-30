import { expect, test } from "@playwright/test";
import { callTool } from "./mcp";
import { takeQuiz } from "./quiz-page";

const words = {
  "burn out": "ينهك نفسه",
  "cut down on": "يقلل من حاجة",
  commute: "المشوار للشغل",
  deadline: "آخر معاد",
};
const sentence = "You should drink more water.";

test("a lesson ends with a quiz that brings back what was missed", async ({ page }) => {
  const { lesson } = await callTool(page, "add_lesson", {
    courseTitle: "Quiz course",
    createCourse: true,
    lessonTitle: "Healthy habits",
    words: Object.entries(words).map(([term, meaningAr]) => ({ term, meaningAr })),
    grammar: [{ title: "Giving advice", explanationAr: "بنستخدم should للنصيحة.", examples: [sentence] }],
  });

  await page.goto(`/lessons/${lesson.id}`);
  await page.getByRole("link", { name: "Take the quiz" }).click();
  await expect(page.getByText("0 / 5 done")).toBeVisible();

  const saveUrl = `**/api/lessons/${lesson.id}/quiz`;
  await page.route(saveUrl, (route) => route.abort(), { times: 1 });
  const failed = page.waitForRequest(saveUrl);
  await takeQuiz(page, { words, sentence, missFirst: true });
  const result = (await failed).postDataJSON();
  const alert = page.getByRole("alert").filter({ hasText: "wasn't saved" });
  await expect(alert).toBeVisible();
  // The time spent before trying again is not part of the quiz.
  await page.waitForTimeout(1_500);
  const saved = page.waitForResponse(saveUrl);
  await alert.getByRole("button", { name: "Try again" }).click();
  expect((await saved).status()).toBe(201);
  // The same result, which still counts on the day it was finished.
  const retried = (await saved).request().postDataJSON();
  expect(retried).toEqual({ ...result, finishedAgoMs: expect.any(Number) });
  expect(retried.finishedAgoMs).toBeGreaterThan(result.finishedAgoMs);
  await expect(alert).toBeHidden();
  await expect(page.getByRole("heading", { name: "4 of 5 right the first time" })).toBeVisible();
  await expect(page.getByRole("list", { name: "To practice again" }).getByRole("listitem")).toHaveCount(1);

  await page.getByRole("link", { name: "Back to lesson" }).click();
  await expect(page.getByRole("link", { name: "Quiz again (last: 4/5)" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("link", { name: /^Quiz: Healthy habits Done/ })).toBeVisible();
});
