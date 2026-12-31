import { expect, test, type Locator, type Page } from "@playwright/test";

/** Opens the first sound that has pairs of words to tell apart. */
async function openSound(page: Page) {
  await page.goto("/speak?tab=sounds");
  const sound = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: /Voiceless TH/ }) });
  await sound.getByRole("button", { name: /Voiceless TH/ }).click();
  return sound;
}

/** The test browser has no voices and no microphone: this one remembers each word it reads. */
async function fakeVoiceAndMicrophone(page: Page) {
  await page.addInitScript(() => {
    const spoken: string[] = [];
    Object.assign(window, { spoken });
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => [],
        cancel: () => {},
        speak: (utterance: SpeechSynthesisUtterance) => {
          spoken.push(utterance.text);
          utterance.onstart?.({} as SpeechSynthesisEvent);
          utterance.onend?.({} as SpeechSynthesisEvent);
        },
      },
    });
    window.Audio = class {
      play = async () => {};
      pause = () => {};
    } as unknown as typeof Audio;
    window.MediaRecorder = class {
      static isTypeSupported = () => true;
      state = "inactive";
      mimeType = "audio/webm";
      ondataavailable: (event: { data: Blob }) => void = () => {};
      onstop = () => {};
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        this.ondataavailable({ data: new Blob(["words"]) });
        this.onstop();
      }
    } as unknown as typeof MediaRecorder;
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => {} }] }) },
    });
  });
}

async function record(page: Page, sound: Locator) {
  await sound.getByRole("button", { name: /^Record/ }).click();
  // The device must not say the word into the microphone.
  await expect(sound.getByRole("button", { name: /pronunciation for/ })).toHaveCount(0);
  await page.waitForTimeout(800);
  await sound.getByRole("button", { name: /^Stop/ }).click();
}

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

  test("a sound drill asks which word was read, then checks what the learner says", async ({ page }) => {
    await fakeVoiceAndMicrophone(page);
    const sound = await openSound(page);
    await sound.getByRole("button", { name: "Play the word" }).click();
    for (let n = 1; n <= 6; n += 1) {
      await expect(sound.getByText(`${n} / 6`)).toBeVisible();
      const word = await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken.at(-1)!);
      await sound.getByRole("button", { name: word, exact: true }).click();
      await expect(sound.getByText("Right!")).toBeVisible();
      await sound.getByRole("button", { name: n < 6 ? "Next" : "See the result" }).click();
    }
    await expect(sound.getByText("6 of 6 right")).toBeVisible();
    await sound.getByRole("button", { name: "Now say them" }).click();

    // Demo Mode has no AI, so nobody heard this: no score is made up and the learner decides.
    const refused = page.waitForResponse((response) => response.url().endsWith("/api/speaking/sound-check"));
    await record(page, sound);
    expect((await refused).status()).toBe(503);
    await expect(sound.getByText("How did it sound?")).toBeVisible();

    await page.route("**/api/speaking/sound-check", async (route) => {
      const { id, said } = route.request().postDataJSON();
      const { weakSounds } = await (await page.request.get("/api/speaking/weak-sounds")).json();
      const words = said.words.map((word: string, i: number) => ({ word, right: i > 0, heardAs: i > 0 ? null : "sink" }));
      return route.fulfill({
        json: {
          check: { words, score: 75, tipAr: null },
          weakSounds: weakSounds.map((item: { id: string }) => (item.id === id ? { ...item, masteryScore: 91 } : item)),
        },
      });
    });
    await record(page, sound);
    await expect(sound.getByText("3 of 4 clear")).toBeVisible();
    await expect(sound.getByText("sounded like sink")).toBeVisible();
    await expect(sound.getByText("How did it sound?")).toBeHidden();
    await expect(sound.getByText("91%")).toBeVisible();
    // One sound at a time: the word stops the learner's own recording.
    await sound.getByRole("button", { name: "Hear yourself" }).click();
    await expect(sound.getByRole("button", { name: "Stop" })).toBeVisible();
    await sound.getByRole("button", { name: /pronunciation for/ }).click();
    await expect(sound.getByRole("button", { name: "Hear yourself" })).toBeVisible();
    await sound.getByRole("button", { name: "Next" }).click();
    await expect(sound.getByText("Read this sentence")).toBeVisible();
  });

  test("without a microphone, a sound drill is saved with one tap on how it went", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "mediaDevices", { value: undefined }));
    const sound = await openSound(page);
    await sound.getByRole("button", { name: "Skip to speaking" }).click();
    await sound.getByRole("button", { name: "Record yourself" }).click();
    // The first answer gets lost, so the second tap says what the page knew before: it must not count twice.
    const sent: object[] = [];
    await page.route("**/api/speaking/weak-sounds", (route) => {
      if (route.request().method() !== "POST") return route.continue();
      sent.push(route.request().postDataJSON());
      return sent.length === 1 ? route.abort() : route.continue();
    });
    await sound.getByRole("button", { name: /^Perfect/ }).click();
    await expect(sound.getByRole("button", { name: /^Perfect/ })).toBeEnabled();
    const drill = page.waitForResponse((response) => response.url().endsWith("/api/speaking/weak-sounds") && response.request().method() === "POST");
    await sound.getByRole("button", { name: /^Perfect/ }).click();
    expect((await drill).ok()).toBe(true);
    expect(sent[0]).not.toHaveProperty("retryAfter");
    expect(sent[1]).toHaveProperty("retryAfter");
    await expect(page.getByText("How did it sound?")).toBeHidden();
  });

  test("only a try whose answer got lost is sent again as the same try", async ({ page }) => {
    await fakeVoiceAndMicrophone(page);
    const sound = await openSound(page);
    await sound.getByRole("button", { name: "Skip to speaking" }).click();
    const sent: object[] = [];
    await page.route("**/api/speaking/weak-sounds", (route) => {
      if (route.request().method() !== "POST") return route.continue();
      sent.push(route.request().postDataJSON());
      return route.fulfill({ status: 404, json: { error: "This sound was updated." } });
    });
    const rate = async () => {
      const count = sent.length;
      await sound.getByRole("button", { name: /^Clear/ }).click();
      await expect.poll(() => sent.length).toBe(count + 1);
      await expect(sound.getByRole("button", { name: /^Clear/ })).toBeEnabled();
      return sent[count];
    };

    // Demo Mode refuses the check, so nothing is saved and the rating is the first one of this try.
    await record(page, sound);
    expect(await rate()).not.toHaveProperty("retryAfter");
    expect(await rate()).not.toHaveProperty("retryAfter");
    // No answer: the check may be saved.
    await page.route("**/api/speaking/sound-check", (route) => route.abort());
    await record(page, sound);
    expect(await rate()).toHaveProperty("retryAfter");
    expect(await rate()).toHaveProperty("retryAfter");
  });

  test("a check that ends after its drill was closed still shows in the list", async ({ page }) => {
    await fakeVoiceAndMicrophone(page);
    let answer = () => {};
    await page.route("**/api/speaking/sound-check", async (route) => {
      const { id, said } = route.request().postDataJSON();
      await new Promise<void>((resolve) => (answer = resolve));
      const { weakSounds } = await (await page.request.get("/api/speaking/weak-sounds")).json();
      return route.fulfill({
        json: {
          check: { words: said.words.map((word: string) => ({ word, right: true, heardAs: null })), score: 100, tipAr: null },
          weakSounds: weakSounds.map((item: { id: string }) => (item.id === id ? { ...item, masteryScore: 99 } : item)),
        },
      });
    });
    const sound = await openSound(page);
    await sound.getByRole("button", { name: "Skip to speaking" }).click();
    const asked = page.waitForRequest((request) => request.url().endsWith("/api/speaking/sound-check"));
    await record(page, sound);
    await asked;
    await sound.getByRole("button", { name: /Voiceless TH/ }).click();
    answer();
    await expect(sound.getByText("99%")).toBeVisible();
    // The list is sorted again: the strongest sound goes last.
    await expect(page.getByRole("region", { name: "Sounds to practice" }).getByRole("listitem").last()).toContainText("99%");
  });

  test("a rating that is saved late does not close the sound opened after it", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "mediaDevices", { value: undefined }));
    let answer = () => {};
    await page.route("**/api/speaking/weak-sounds", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const { id } = route.request().postDataJSON();
      await new Promise<void>((resolve) => (answer = resolve));
      const { weakSounds } = await (await page.request.get("/api/speaking/weak-sounds")).json();
      return route.fulfill({
        json: { weakSounds: weakSounds.map((item: { id: string }) => (item.id === id ? { ...item, masteryScore: 97 } : item)) },
      });
    });
    const sound = await openSound(page);
    await sound.getByRole("button", { name: "Skip to speaking" }).click();
    await sound.getByRole("button", { name: "Record yourself" }).click();
    const rated = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith("/weak-sounds"));
    await sound.getByRole("button", { name: /^Clear/ }).click();
    await rated;
    const other = page.getByRole("button", { name: /Voiced Labiodental V/ });
    await other.click();
    answer();
    await expect(sound.getByText("97%")).toBeVisible();
    await expect(other).toHaveAttribute("aria-expanded", "true");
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
      if (tab === "sounds") await (await openSound(page)).getByRole("button", { name: "Skip to speaking" }).click();
      else await page.goto(`/speak?tab=${tab}`);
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
