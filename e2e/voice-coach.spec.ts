import { expect, test } from "@playwright/test";

// Runs after today.spec.ts (files run in name order), which needs a day without any speaking yet.
test.describe("speaking", () => {
  test("a typed conversation ends in corrections that can be added to review", async ({ page }) => {
    await page.goto("/speak");
    await expect(page.getByRole("button", { name: "Tap to speak" })).toBeInViewport();
    await expect(page.getByRole("button", { name: /^Finish/ })).toHaveCount(0);

    await page.getByRole("button", { name: "Type" }).click();
    await page.getByLabel("Your answer in English").fill("I am agree with my team and we discuss about the plan.");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: "I am agree with my team" })).toBeVisible();
    // Another tab would lose the conversation.
    await expect(page.getByRole("tab", { name: "Sounds" })).toBeHidden();

    const saved = page.waitForRequest((request) => request.url().endsWith("/api/speaking/session") && request.method() === "POST");
    await page.getByRole("button", { name: "Finish and see my corrections" }).click();
    // Nobody heard a typed conversation, so it must not count weak sounds.
    expect((await saved).postDataJSON().mode).toBe("text");

    await expect(page.getByRole("heading", { name: /to say better$/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Practice your sounds" })).toHaveCount(0);
    await page.getByRole("button", { name: "Add to review" }).first().click();
    await expect(page.getByRole("button", { name: "In your review" }).first()).toBeVisible();

    // After the first talk of a day with a lesson, the same button asks for the second one.
    await page.getByRole("button", { name: /^(New conversation|Say it again, better)$/ }).click();
    await expect(page.getByText("I am agree with my team and")).toBeHidden();
    await expect(page.getByRole("tab", { name: "Sounds" })).toBeVisible();
  });

  test("a link can choose the partner, and the learner can change it", async ({ page }) => {
    await page.goto("/speak?persona=swe_interviewer");
    await expect(page.getByText("Thanks for joining today!")).toBeVisible();
    await page.getByRole("button", { name: /Talking to: Job interview/ }).focus();
    await page.keyboard.press("Enter");
    // The keyboard goes on inside the sheet, not behind it.
    await expect(page.getByRole("dialog").locator(":focus")).toHaveCount(1);
    await page.getByRole("dialog").getByRole("button", { name: /IELTS examiner/ }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(page.getByText("Let's start with Part 1")).toBeVisible();
  });

  test("the second time shows its sentences without any words, and keep talking stays in the first", async ({ page }) => {
    // A lesson with only grammar, right after the first conversation of the day.
    const plan = {
      lesson: null, words: [], grammar: [], mistakes: [], weakSounds: [], lastSession: null,
      secondRound: {
        topic: "Work",
        learnerSaid: "I am agree.",
        corrections: [{ userSentence: "I am agree.", correctedSentence: "I agree.", explanationAr: "" }],
      },
    };
    await page.route(/\/api\/speaking\/plan/, (route) => {
      const carriedOn = new URL(route.request().url()).searchParams.has("conversationId");
      return route.fulfill({ json: { plan: carriedOn ? { ...plan, secondRound: null } : plan } });
    });
    await page.goto("/speak");
    const secondTime = page.getByRole("region", { name: "Second time" });
    await expect(secondTime.getByText("I agree.")).toBeVisible();
    await expect(page.getByRole("region", { name: "Words to use" })).toHaveCount(0);

    const say = async (text: string) => {
      const turn = page.waitForRequest((request) => request.url().endsWith("/api/speaking/turn"));
      await page.getByLabel("Your answer in English").fill(text);
      await page.getByRole("button", { name: "Send" }).click();
      return (await turn).postDataJSON();
    };
    await page.getByRole("button", { name: "Type" }).click();
    expect(await say("I like my work.")).not.toHaveProperty("conversationId");
    const saved = page.waitForRequest((request) => request.url().endsWith("/api/speaking/session") && request.method() === "POST");
    await page.getByRole("button", { name: "Finish and see my corrections" }).click();
    const { conversationId } = (await saved).postDataJSON();
    await page.getByRole("button", { name: "Keep talking" }).click();
    await expect(page.getByText("I like my work.")).toBeVisible();
    await expect(secondTime).toHaveCount(0);
    expect(await say("I also like my team.")).toMatchObject({ conversationId });
  });

  test("a sound drill is saved with one tap on how it went", async ({ page }) => {
    await page.goto("/speak?tab=sounds");
    const sound = page.getByRole("region", { name: "Sounds to practice" }).getByRole("listitem").first();
    await sound.getByRole("button").first().click();
    const drill = page.waitForResponse((response) => response.url().endsWith("/api/speaking/weak-sounds") && response.request().method() === "POST");
    await sound.getByRole("button", { name: /^Perfect/ }).click();
    expect((await drill).ok()).toBe(true);
    await expect(page.getByText("How did it sound?")).toBeHidden();
  });

  test("a journal answer comes back corrected", async ({ page }) => {
    await page.goto("/speak?tab=journal");
    await page.getByLabel("Your answer in English").fill("Today I am agree with the new plan.");
    await page.getByRole("button", { name: "Correct my English" }).click();
    await expect(page.getByRole("button", { name: "Listen to the better version" }).first()).toBeVisible();
  });

  test("a long conversation goes on, and time on the page before it is not practice", async ({ page }) => {
    await page.clock.install();
    await page.goto("/speak");
    await page.getByRole("button", { name: "Type" }).click();
    await page.clock.fastForward("03:00:00");
    const answer = page.getByLabel("Your answer in English");
    for (let n = 1; n <= 22; n += 1) {
      await answer.fill(`This is my answer number ${n}.`);
      await page.getByRole("button", { name: "Send" }).click();
      await expect(page.getByText(`This is my answer number ${n}.`)).toBeVisible();
    }
    const saved = page.waitForResponse((response) => response.url().endsWith("/api/speaking/session") && response.request().method() === "POST");
    await page.getByRole("button", { name: "Finish and see my corrections" }).click();
    expect((await saved).status()).toBe(201);
    expect((await saved).request().postDataJSON().durationSec).toBeLessThan(600);
  });

  for (const tab of ["journal", "sounds"]) {
    test(`a microphone allowed after leaving the ${tab} tab is closed again`, async ({ page }) => {
      await page.addInitScript(() => {
        const track = { stopped: false, stop: () => (track.stopped = true) };
        const state = { asked: false, allow: () => {}, track, recorders: 0 };
        window.MediaRecorder = class {
          static isTypeSupported = () => true;
          state = "inactive";
          constructor() {
            state.recorders += 1;
          }
          start() {}
          stop() {}
        } as unknown as typeof MediaRecorder;
        Object.assign(window, { mic: state });
        Object.defineProperty(navigator, "mediaDevices", {
          value: {
            getUserMedia: () => {
              state.asked = true;
              return new Promise((resolve) => (state.allow = () => resolve({ getTracks: () => [track] })));
            },
          },
        });
      });
      type Mic = { mic: { asked: boolean; allow: () => void; track: { stopped: boolean }; recorders: number } };
      await page.goto(`/speak?tab=${tab}`);
      if (tab === "sounds") {
        await page.getByRole("region", { name: "Sounds to practice" }).getByRole("listitem").first().getByRole("button").first().click();
      }
      await page.getByRole("button", { name: /^(Speak for one minute|Record yourself)/ }).first().click();
      await expect.poll(() => page.evaluate(() => (window as unknown as Mic).mic.asked)).toBe(true);
      await page.getByRole("tab", { name: "Talk" }).click();
      await page.evaluate(() => (window as unknown as Mic).mic.allow());
      await expect.poll(() => page.evaluate(() => (window as unknown as Mic).mic.track.stopped)).toBe(true);
      expect(await page.evaluate(() => (window as unknown as Mic).mic.recorders)).toBe(0);
    });
  }

  test("a recording that didn't get through can be sent again", async ({ page }) => {
    // The test browser has no microphone.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "mediaDevices", {
        value: { getUserMedia: async () => new AudioContext().createMediaStreamDestination().stream },
      });
      class Recorder {
        static isTypeSupported = () => true;
        state = "inactive";
        mimeType = "audio/webm";
        ondataavailable?: (event: { data: Blob }) => void;
        onstop?: () => void;
        start() {
          this.state = "recording";
        }
        stop() {
          this.state = "inactive";
          this.ondataavailable?.({ data: new Blob(["what I said"]) });
          this.onstop?.();
        }
      }
      Object.assign(window, { MediaRecorder: Recorder });
    });
    let isOffline = true;
    const sent: string[] = [];
    await page.route("**/api/speaking/turn", (route) => {
      sent.push(route.request().postDataJSON().audioBase64);
      return isOffline ? route.abort() : route.continue();
    });
    await page.goto("/speak");
    await page.getByRole("button", { name: "Tap to speak" }).click();
    await page.getByRole("button", { name: /^Send \(/ }).click();
    await expect(page.getByText("Your recording wasn't sent.")).toBeVisible();

    // Another partner starts a new conversation: the learner is told it drops the recording.
    await page.getByRole("button", { name: /^Talking to/ }).click();
    await expect(page.getByRole("button", { name: /start over/i })).toBeVisible();
    await page.keyboard.press("Escape");

    isOffline = false;
    await page.getByRole("button", { name: "Send again" }).click();
    await expect(page.getByRole("button", { name: "Finish and see my corrections" })).toBeVisible();
    await expect(page.getByText("Your recording wasn't sent.")).toHaveCount(0);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toBe(sent[0]);
  });
});
