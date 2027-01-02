import { expect, test } from "@playwright/test";
import { callTool } from "./mcp";

const exam = {
  title: "Level 9 speaking exam",
  takenOn: "2026-12-28",
  score: "78/100",
  summaryAr: "إجاباتك واضحة ومنظمة. محتاج تركز على زمن الماضي والـ articles.",
  strengths: ["بترد على السؤال مباشرة وبتدي أمثلة", "نطقك واضح"],
  weakPoints: ["زمن الماضي البسيط وإنت بتحكي", "استخدام a و the"],
  mistakesSavedBefore: true,
  questions: [
    {
      question: "How do you usually deal with stress at work?",
      answer: "When I feel stress, I go for walk and I am listen to music.",
      suggestedAnswer:
        "Whenever I'm under pressure, I go for a walk to clear my head, and I listen to music on the way.",
      explanationAr:
        "بدل feel stress، النيتيف بيقولوا under pressure. و to clear my head بتوضح ليه بتتمشى، وده بيخلي إجابتك أغنى.",
      mistakes: [
        {
          userSentence: "I am listen to music",
          correctedSentence: "I listen to music",
          explanationAr: "العادة بتاخد المضارع البسيط من غير am.",
          severity: "high",
        },
        {
          userSentence: "go for walk",
          correctedSentence: "go for a walk",
          explanationAr: "walk هنا اسم بيتعد، فلازم a قبله.",
        },
      ],
    },
    {
      question: "Tell me about a project you are proud of.",
      answer: "Last year I build a website for my company.",
      suggestedAnswer: "Last year I built a website for my company, and it cut our support calls in half.",
      explanationAr: "built هي الماضي من build. وإضافة النتيجة بتخلي الإجابة أقوى.",
      mistakes: [
        {
          userSentence: "Last year I build",
          correctedSentence: "Last year I built",
          explanationAr: "Last year يعني ماضي، فالفعل built.",
          severity: "high",
        },
      ],
    },
  ],
};

test("an exam an assistant saved can be read, taken again and compared", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await callTool(page, "save_exam", exam);

  await page.goto("/learn?tab=course");
  await page.getByRole("link", { name: /^My exams/ }).click();
  await page.getByRole("link", { name: /Level 9 speaking exam/ }).click();
  await expect(page.getByText("78/100")).toBeVisible();
  await expect(page.getByText(/النيتيف بيقولوا under pressure/)).toBeVisible();
  await page.getByRole("link", { name: "Take it again" }).click();

  await expect(page.getByText("Question 1 of 2")).toBeVisible();
  // Nothing gives the answer away before the learner tries.
  await expect(page.getByText("Suggested answer")).toHaveCount(0);
  await page.getByRole("button", { name: "Type instead" }).click();
  await page.getByLabel("Your answer").fill("I go for a walk, but I am listen to music at home.");
  await page.getByRole("button", { name: "Check my answer" }).click();
  await expect(page.getByText("Fixed", { exact: true })).toBeVisible();
  await expect(page.getByText("Again", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next question" }).click();
  await expect(page.getByText("Question 2 of 2")).toBeVisible();

  // A refresh keeps the first answer.
  await page.reload();
  await expect(page.getByText("Question 2 of 2")).toBeVisible();
  await page.getByRole("button", { name: "Type instead" }).click();
  await page.getByLabel("Your answer").fill("Last year I built a website.");
  await page.getByRole("button", { name: "Check my answer" }).click();

  // A save that fails can be sent again.
  await page.route("**/retakes", (route) => route.abort(), { times: 1 });
  await page.getByRole("button", { name: "See the result" }).click();
  await expect(page.getByRole("heading", { name: "2 of 3 old mistakes fixed" })).toBeVisible();
  await page.getByRole("button", { name: "Save it" }).click();
  await expect(page.getByText("Saved. It counts toward today's goal.")).toBeVisible();
  await page.getByRole("link", { name: "Compare with the exam" }).click();
  await expect(page.getByText("Last retake: 2 of 3 old mistakes fixed")).toBeVisible();
  await expect(page.getByText("Last year I built a website.", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a retake that was sent takes no more answers after a refresh", async ({ page }) => {
  await callTool(page, "save_exam", { ...exam, title: "Short retake" });
  await page.goto("/exams");
  await page.getByRole("link", { name: /Short retake/ }).click();
  await page.getByRole("link", { name: "Take it again" }).click();
  await page.getByRole("button", { name: "Type instead" }).click();
  await page.getByLabel("Your answer").fill("I go for a walk.");
  await page.getByRole("button", { name: "Check my answer" }).click();

  // The server may have saved it even though the reply never came.
  await page.route("**/retakes", (route) => route.abort(), { times: 1 });
  await page.getByRole("button", { name: "Finish here" }).click();
  await expect(page.getByText("This retake isn't saved yet.")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Save it" }).click();
  await expect(page.getByText("Saved. It counts toward today's goal.")).toBeVisible();
});

test("a pasted exam is checked by the learner before it is saved", async ({ page }) => {
  const found = { ...exam, title: "Pasted exam", mistakesSavedBefore: undefined };
  await page.route("**/api/exams/read", (route) => route.fulfill({ json: { exam: found } }));
  await page.goto("/exams");
  await page.getByRole("button", { name: /^Add( an exam)?$/ }).click();
  await page.getByLabel("Exam text").fill("Q: How do you usually deal with stress at work? A: I go for walk.");
  await page.getByRole("button", { name: "Read it" }).click();
  await page.getByLabel("Exam name").fill("Mock exam");
  await page.getByRole("button", { name: "Save exam" }).click();
  await expect(page.getByRole("heading", { name: "Mock exam" })).toBeVisible();

  await page.getByRole("button", { name: "Remove exam" }).click();
  await page.getByRole("button", { name: "Remove exam" }).click();
  await expect(page).toHaveURL(/\/exams$/);
  await expect(page.getByRole("link", { name: /Mock exam/ })).toHaveCount(0);
});
