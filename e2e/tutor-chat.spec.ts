import { expect, test, type Page } from "@playwright/test";

declare global {
  interface Window {
    /** Sends one event of the faked answer, or drops the connection. */
    tutorSend: (event: object | "drop") => void;
    /** What the page sent with each question. */
    tutorQuestions: { messageId: string; chatId: string }[];
  }
}

/** Demo Mode has no AI: this answers questions with a stream that the test writes step by step. */
async function fakeTutorStream(page: Page) {
  await page.addInitScript(() => {
    const realFetch = window.fetch.bind(window);
    window.tutorQuestions = [];
    window.fetch = async (input, init) => {
      if (input !== "/api/assistant" || init?.method !== "POST") return realFetch(input, init);
      window.tutorQuestions.push(JSON.parse(init.body as string));
      const encoder = new TextEncoder();
      const body = new ReadableStream({
        start(controller) {
          window.tutorSend = (event) =>
            event === "drop"
              ? controller.error(new TypeError("network error"))
              : controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        },
      });
      return new Response(body);
    };
  });
}

const openTutor = (page: Page) => page.getByRole("button", { name: "Ask AI Tutor" }).click();
const box = (page: Page) => page.getByLabel("Ask your personal AI tutor");

async function ask(page: Page, question: string) {
  await box(page).fill(question);
  await page.getByRole("button", { name: "Send message to AI Tutor" }).click();
}

test.describe("the AI tutor", () => {
  // The server can be one with a real history (E2E_BASE_URL): only chats made here are deleted.
  const made = new Set<string>();

  test.beforeEach(({ page }) => {
    made.clear();
    page.on("request", (sent) => {
      if (sent.method() === "POST" && new URL(sent.url()).pathname === "/api/assistant") {
        made.add(sent.postDataJSON().chatId);
      }
    });
  });

  test.afterEach(async ({ request, baseURL }) => {
    for (const id of made) {
      const response = await request.delete(`/api/assistant/${id}`, { headers: { origin: baseURL! } });
      // 404: the test deleted it itself.
      expect([200, 404]).toContain(response.status());
    }
  });

  test("keeps chats apart, lists them and deletes one", async ({ page, request }) => {
    const before = (await (await request.get("/api/assistant")).json()).chats.length;
    await page.goto("/");
    await openTutor(page);
    await page.getByRole("button", { name: "New chat" }).click();
    await page.getByRole("button", { name: "Quiz me on words I struggled with" }).click();
    await expect(page.getByText(/يلا نعمل اختبار سريع/)).toBeVisible();

    await page.getByRole("button", { name: "New chat" }).click();
    await ask(page, "إزاي أفرق بين since و for؟");
    await expect(page.getByRole("list", { name: "Words from this answer" })).toBeVisible();

    // The newest chat is back after a reload.
    await page.reload();
    await openTutor(page);
    await expect(page.getByText("إزاي أفرق بين since و for؟")).toBeVisible();

    await page.getByRole("button", { name: "History" }).click();
    const chats = page.getByRole("list", { name: "Your chats" }).getByRole("listitem");
    await expect(chats).toHaveCount(before + 2);
    // The newest chat is first.
    await expect(chats.first()).toContainText("إزاي أفرق بين since و for؟");
    await chats.first().getByRole("button", { name: /^Delete chat/ }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(chats).toHaveCount(before + 1);
    await chats.first().getByRole("button", { name: /^Quiz me/ }).click();
    await expect(page.getByText(/يلا نعمل اختبار سريع/)).toBeVisible();
  });

  test("shows the thinking and the reply while they are written", async ({ page }) => {
    await fakeTutorStream(page);
    await page.goto("/");
    await openTutor(page);
    await page.getByRole("button", { name: "New chat" }).click();
    await ask(page, "When do I use since?");
    await expect(page.getByRole("status").filter({ hasText: "Sending your question" })).toBeVisible();
    await page.evaluate(() => window.tutorSend({ type: "saved" }));
    await page.evaluate(() => window.tutorSend({ type: "thinking" }));
    await page.evaluate(() => window.tutorSend({ type: "thought", text: "**Comparing the tenses**" }));
    await expect(page.getByText("Comparing the tenses", { exact: true })).toBeVisible();
    await page.evaluate(() => window.tutorSend({ type: "text", text: "استخدم since" }));
    await expect(page.getByTestId("reply-in-progress")).toHaveText("استخدم since");
    await page.evaluate(() => window.tutorSend({ type: "text", text: " مع نقطة البداية" }));
    await expect(page.getByTestId("reply-in-progress")).toHaveText("استخدم since مع نقطة البداية");
  });

  test("keeps the question and says why when the connection drops", async ({ page }) => {
    await fakeTutorStream(page);
    await page.goto("/");
    await openTutor(page);
    await page.getByRole("button", { name: "New chat" }).click();
    await ask(page, "When do I use since?");
    await page.evaluate(() => window.tutorSend({ type: "saved" }));
    await page.evaluate(() => window.tutorSend("drop"));
    await expect(page.getByRole("alert").filter({ hasText: "The connection dropped" })).toBeVisible();
    await expect(page.getByText("When do I use since?")).toBeVisible();

    await page.getByRole("button", { name: "Try again" }).click();
    const reply = { id: "r1", role: "assistant", content: "مع نقطة البداية", createdAt: "2027-01-01T12:00:00Z" };
    await page.evaluate((done) => window.tutorSend({ type: "done", reply: done }), reply);
    await expect(page.getByText("مع نقطة البداية")).toBeVisible();
    await expect(page.getByText("When do I use since?")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
    // The same question in the same chat: a reply that was ready must not be written twice.
    const [first, second] = await page.evaluate(() => window.tutorQuestions);
    expect(second).toEqual(first);
  });

  test("sits above the on-screen keyboard, and comes back down after it", async ({ page }) => {
    await page.goto("/");
    await openTutor(page);
    const bottom = async () => {
      const area = (await box(page).boundingBox())!;
      return page.viewportSize()!.height - area.y - area.height;
    };
    await expect.poll(bottom).toBeLessThan(60);
    const keyboard = (height: number) =>
      page.evaluate((covered) => {
        Object.defineProperty(window.visualViewport, "height", { value: window.innerHeight - covered, configurable: true });
        window.visualViewport!.dispatchEvent(new Event("resize"));
      }, height);
    await keyboard(300);
    await expect.poll(bottom).toBeGreaterThan(300);
    await keyboard(0);
    await expect.poll(bottom).toBeLessThan(60);
  });
});
