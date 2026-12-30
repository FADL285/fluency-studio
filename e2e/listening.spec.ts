import { expect, test, type Page } from "@playwright/test";

/** Minutes and listening from the progress endpoint, as the Today page gets them. */
async function listeningMinutes(page: Page): Promise<number> {
  const response = await page.request.get("/api/progress");
  return (await response.json()).today.listeningMinutes;
}

/** The test browser has no voices: this one reads every line in three seconds. */
async function addVoice(page: Page): Promise<void> {
  await page.addInitScript(() => {
    let timer: ReturnType<typeof setTimeout>;
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => [],
        cancel: () => clearTimeout(timer),
        speak: (utterance: SpeechSynthesisUtterance) => {
          utterance.onstart?.({} as SpeechSynthesisEvent);
          timer = setTimeout(() => utterance.onend?.({} as SpeechSynthesisEvent), 3_000);
        },
      },
    });
  });
}

test.describe("listening in Media", () => {
  test("counts time read aloud toward today's goal, not time paused", async ({ page }) => {
    await addVoice(page);
    const before = await listeningMinutes(page);
    await page.goto("/media/media-bridge-b1-culips-cafe");
    await page.getByRole("button", { name: "Play media audio" }).click();
    await page.waitForTimeout(9_000);
    await page.getByRole("button", { name: "Pause playback" }).click();
    await page.waitForTimeout(6_000);
    await page.getByRole("link", { name: "Back to Media Hub" }).click();
    await expect.poll(() => listeningMinutes(page)).toBeGreaterThan(before);
    expect((await listeningMinutes(page)) - before).toBeLessThanOrEqual(0.2);

    await page.goto("/");
    await expect(page.getByText(/min listening/)).toBeVisible();
  });

  test("counts a video started with its own play button", async ({ page }) => {
    // Stands in for YouTube's player: reports its state once asked, then plays for six seconds.
    await page.route("https://www.youtube-nocookie.com/embed/**", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<script>
          const tell = (event, info) => parent.postMessage(JSON.stringify({ event, info, channel: "widget" }), "*");
          let asked = false;
          addEventListener("message", ({ data }) => {
            if (asked || JSON.parse(data).event !== "listening") return;
            asked = true;
            tell("initialDelivery", { playerState: -1 });
            tell("infoDelivery", { playerState: 1 });
            setTimeout(() => tell("infoDelivery", { playerState: 2 }), 6500);
          });
        </script>`,
      }),
    );
    const before = await listeningMinutes(page);
    await page.goto("/media/media-rachel-fast-speech");
    await page.waitForTimeout(9_000);
    await page.getByRole("link", { name: "Back to Media Hub" }).click();
    await expect.poll(() => listeningMinutes(page)).toBeGreaterThan(before);
  });

  test("stops counting after the last line, and keeps time heard offline for later", async ({ page }) => {
    await addVoice(page);
    // Playwright can't stop these requests, because they are made to outlive their page.
    await page.addInitScript(() => {
      const send = window.fetch;
      window.fetch = (input, init) =>
        sessionStorage.getItem("offline") && String(input).endsWith("/api/media/listening")
          ? Promise.reject(new TypeError("offline"))
          : send(input, init);
    });
    await page.clock.install();
    const before = await listeningMinutes(page);
    // Its lines end at 1:10, but its clock runs on to the six minutes of the original recording.
    await page.goto("/media/media-bbc-6min-procrastination");
    const play = page.getByRole("button", { name: "Play media audio" });
    await expect(play).toBeVisible();
    await page.evaluate(() => sessionStorage.setItem("offline", "1"));
    await play.click();
    await page.clock.runFor(180_000);
    await page.getByRole("button", { name: "Pause playback" }).click();
    await page.getByRole("link", { name: "Back to Media Hub" }).click();
    await expect(page).toHaveURL(/\/media$/);
    expect(await listeningMinutes(page)).toBe(before);

    await page.evaluate(() => sessionStorage.removeItem("offline"));
    await page.goto("/");
    await expect.poll(() => listeningMinutes(page)).toBeGreaterThan(before);
    const heard = (await listeningMinutes(page)) - before;
    expect(heard).toBeGreaterThanOrEqual(1);
    expect(heard).toBeLessThanOrEqual(1.4);
  });
});
