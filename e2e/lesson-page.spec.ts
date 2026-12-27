import { expect, test } from "@playwright/test";
import { callTool } from "./mcp";

test("a lesson shows its words first and keeps the forms folded", async ({ page }) => {
  const { lesson } = await callTool(page, "add_lesson", {
    courseTitle: "Lesson page",
    createCourse: true,
    lessonTitle: "Small talk",
    words: [{ term: "catch up", meaningAr: "يتكلموا ويطمنوا على بعض" }],
  });
  await page.goto(`/lessons/${lesson.id}`);
  await expect(page.getByRole("link", { name: /^Review this lesson/ })).toBeInViewport();
  await expect(page.getByText("يتكلموا ويطمنوا على بعض")).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Grammar/ })).toHaveCount(0);

  const form = page.getByLabel("Paste the lesson's words, one per line");
  await expect(form).toBeHidden();
  await page.getByText("Edit this lesson").click();
  await form.fill("run into - يقابل صدفة");
  await page.getByRole("button", { name: "Add 1 word" }).click();
  await expect(page.getByText("run into", { exact: true })).toBeVisible();
  // Still open, for the next words.
  await expect(form).toBeVisible();
});

test("an empty lesson starts with its forms open and can be removed", async ({ page }) => {
  const { course } = await (await page.request.post("/api/courses", { data: { title: "Empty course" } })).json();
  const { lesson } = await (
    await page.request.post(`/api/courses/${course.id}/lessons`, { data: { title: "Nothing yet" } })
  ).json();
  await page.goto(`/lessons/${lesson.id}`);
  await expect(page.getByLabel("Paste the lesson's words, one per line")).toBeVisible();

  let finish = () => {};
  const held = new Promise<void>((resolve) => (finish = resolve));
  await page.route(`**/api/lessons/${lesson.id}`, async (route) => {
    if (route.request().method() === "DELETE") await held;
    await route.continue();
  });
  const remove = page.getByRole("button", { name: "Remove lesson" });
  await remove.click();
  await remove.click();
  // A second click must not ask for it again.
  await expect(remove).toBeDisabled();
  finish();
  await expect(page).toHaveURL(/\/courses\//);
});
