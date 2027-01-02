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
    // Stands in for YouTube's player: reports its state once asked, and its button plays for six seconds.
    await page.route("https://www.youtube-nocookie.com/embed/**", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<button onclick="play()">Play video</button><script>
          const tell = (event, info) => parent.postMessage(JSON.stringify({ event, info, channel: "widget" }), "*");
          let asked = false;
          addEventListener("message", ({ data }) => {
            if (asked || JSON.parse(data).event !== "listening") return;
            asked = true;
            tell("initialDelivery", { playerState: -1 });
          });
          const play = () => {
            tell("infoDelivery", { playerState: 1 });
            setTimeout(() => tell("infoDelivery", { playerState: 2 }), 6500);
          };
        </script>`,
      }),
    );
    const before = await listeningMinutes(page);
    await page.goto("/media/media-rachel-fast-speech");
    await page.getByRole("button", { name: "Watch the related video" }).click();
    // Long enough for the page to ask the video for its state.
    await page.waitForTimeout(1_500);
    // Sent to the button itself: on the phone size, a click doesn't reach a frame of another site.
    await page.frameLocator("iframe").getByRole("button", { name: "Play video" }).dispatchEvent("click");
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
    // Its lines end at 1:10, and so does the lesson.
    await page.goto("/media/media-bbc-6min-procrastination");
    const play = page.getByRole("button", { name: "Play media audio" });
    await expect(play).toBeVisible();
    await page.evaluate(() => sessionStorage.setItem("offline", "1"));
    await play.click();
    await page.clock.runFor(67_000);
    await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
    await page.clock.runFor(8_000);
    await expect(play).toBeVisible();
    await page.clock.runFor(105_000);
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

/** A stand-in for YouTube's player that obeys play and pause, and says each second where it is. */
const FAKE_VIDEO = `<script>
  let state = -1, last = -1, time = 0, asked = false;
  // The page shows every state the video went through: 1 is playing, 2 is paused.
  const show = () => { if (state !== last) document.body.append(last = state); };
  const tell = () => show() || parent.postMessage(JSON.stringify({ event: "infoDelivery", info: { playerState: state, currentTime: time, duration: 95 } }), "*");
  // Like the real one, it takes a moment to obey.
  addEventListener("message", ({ data }) => setTimeout(() => {
    const { event, func, args } = JSON.parse(data);
    if (event === "listening") asked = true;
    if (func === "playVideo") state = 1;
    if (func === "pauseVideo" && state === 1) state = 2;
    if (func === "seekTo") time = args[0];
    if (asked) tell();
  }, 400));
  setInterval(() => { if (state === 1) { time += 1; tell(); } }, 1000);
</script>`;

test("an imported video plays alone, and its own time moves the lesson", async ({ page }) => {
  await page.addInitScript(() => {
    let spoken: string[] = [];
    Object.defineProperty(window, "spoken", { get: () => spoken });
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => [],
        cancel: () => (spoken = []),
        speak: (utterance: SpeechSynthesisUtterance) => {
          spoken.push(utterance.text);
          utterance.onstart?.({} as SpeechSynthesisEvent);
        },
      },
    });
  });
  const spoken = () => page.evaluate(() => (window as unknown as { spoken: string[] }).spoken);
  await page.route("https://www.youtube-nocookie.com/embed/**", (route) =>
    route.fulfill({ contentType: "text/html", body: FAKE_VIDEO }),
  );
  const response = await page.request.post("/api/media", {
    data: {
      sourceType: "youtube",
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      title: "Ordering coffee",
      transcriptText: "Good morning, what can I get you?\nCould I have a flat white, please?\nSure, anything to eat with that?",
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const { item } = await response.json();

  await page.goto(`/media/${item.id}`);
  await page.getByRole("button", { name: "Play media audio" }).click();
  await expect(page.getByText("0:03 / 1:35")).toBeVisible();
  expect(await spoken()).toEqual([]);

  // One line by the voice: the video makes way for it and stays where it was.
  await page.getByRole("button", { name: /^Clip 2/ }).click();
  const video = page.frameLocator("iframe").locator("body");
  await expect(video).toHaveText("12");
  expect(await spoken()).toEqual(["Could I have a flat white, please?"]);
  await expect(page.getByRole("button", { name: "Play media audio" })).toBeVisible();

  // A line chosen before the video could start: the late start must not cut it off.
  await page.getByRole("button", { name: "Play media audio" }).click();
  await page.getByRole("button", { name: /^Clip 3/ }).click();
  await expect(video).toHaveText("1212");
  expect(await spoken()).toEqual(["Sure, anything to eat with that?"]);

  // Sounds outside the player: the video makes way for them too, and they make way for it.
  const play = page.getByRole("button", { name: "Play media audio" });
  await play.click();
  await expect(video).toHaveText("12121");
  await page.getByRole("tab", { name: "Shadowing" }).click();
  await page.getByRole("button", { name: "Hear the line" }).click();
  await expect(video).toHaveText("121212");
  expect(await spoken()).toEqual(["Good morning, what can I get you?"]);
  await play.click();
  await expect(video).toHaveText("1212121");
  expect(await spoken()).toEqual([]);
  await expect(page.getByRole("button", { name: "Hear the line" })).toBeVisible();
});

test("a dictation sentence is read alone, without the lesson going on after it", async ({ page }) => {
  await addVoice(page);
  await page.goto("/media/media-bridge-b1-culips-cafe");
  await page.getByRole("tab", { name: "Dictation" }).click();
  await page.getByRole("button", { name: "Play media audio" }).click();
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await page.getByRole("button", { name: /^Play Segment/ }).click();
  await expect(page.getByRole("button", { name: "Play media audio" })).toBeVisible();
  await page.waitForTimeout(4_000);
  await expect(page.getByRole("button", { name: "Play media audio" })).toBeVisible();
});

test("a lesson ends even when the browser never says its voice has finished", async ({ page }) => {
  await page.addInitScript(() => {
    let lines = 0;
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => [],
        cancel: () => {},
        speak: (utterance: SpeechSynthesisUtterance) => {
          utterance.onstart?.({} as SpeechSynthesisEvent);
          // Only the last of the five lines never ends.
          if (++lines < 5) setTimeout(() => utterance.onend?.({} as SpeechSynthesisEvent), 3_000);
        },
      },
    });
  });
  await page.clock.install();
  await page.goto("/media/media-bbc-6min-procrastination");
  const play = page.getByRole("button", { name: "Play media audio" });
  await play.click();
  await page.clock.runFor(75_000);
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await page.clock.runFor(20_000);
  await expect(play).toBeVisible();
});

test("shadowing is one tap from Speak, and its tab is on the screen", async ({ page }) => {
  await page.goto("/speak");
  await page.getByRole("link", { name: /^Shadowing/ }).click();
  await page.getByRole("link", { name: /^Shadowing: Rachel/ }).click();
  await expect(page.getByRole("button", { name: "Hear the line" })).toBeVisible();
  // A drill is sound only: no video frame, and no second player above the shadowing buttons.
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Play media audio" })).toBeHidden();
  const width = page.viewportSize()!.width;
  for (const tab of await page.getByRole("tab").all()) {
    const box = (await tab.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  }
  await page.getByRole("button", { name: "Next line" }).click();
  await expect(page.getByText("Line 2 of 6")).toBeVisible();
});

test("a lesson added from Shadowing opens on Shadowing", async ({ page }) => {
  await page.goto("/media?mode=shadowing");
  await page.getByRole("button", { name: "Add a lesson" }).click();
  await page.getByRole("button", { name: "Article", exact: false }).last().click();
  await page.locator("#media-import-title").fill("Ordering lunch");
  await page.locator("#media-import-text").fill("Hi, could I get a table for two?\nSure, please follow me.\nThanks, can we see the menu?");
  await page.getByRole("button", { name: "Add the lesson" }).click();
  await expect(page).toHaveURL(/\/media\/[^/]+\?mode=shadowing$/);
  await expect(page.getByRole("button", { name: "Hear the line" })).toBeVisible();
});
