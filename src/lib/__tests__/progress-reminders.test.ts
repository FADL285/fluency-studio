import { describe, expect, it } from "vitest";
import { buildProgress, shiftDayKey } from "@/lib/progress/compute";
import { isAllowedPushEndpoint } from "@/lib/reminders/config";
import { buildReminderMessage } from "@/lib/reminders/message";

const base = {
  timeZone: "Africa/Cairo",
  todayKey: "2026-12-19",
  goalMinutes: 20,
  streak: 3,
  days: [],
  due: [],
  retention: { remembered: 0, total: 0 },
  cards: [],
  courses: [],
};

describe("buildProgress", () => {
  it("moves overdue cards into today and drops days past the forecast", () => {
    const p = buildProgress({
      ...base,
      due: [
        { day: "2026-12-10", due: 4 },
        { day: "2026-12-19", due: 3 },
        { day: "2026-12-20", due: 5 },
        { day: "2026-12-26", due: 9 },
      ],
    });
    expect(p.forecast.map((d) => d.due)).toEqual([7, 5, 0, 0, 0, 0, 0]);
    expect(p.forecast.at(-1)?.day).toBe("2026-12-25");
  });

  it("fills 84 days of history ending today and sums the last 7", () => {
    const p = buildProgress({
      ...base,
      days: [
        { day: "2026-12-19", reviews: 10, ms: 90_000 },
        { day: "2026-12-13", reviews: 5, ms: 60_000 },
        { day: "2026-12-12", reviews: 50, ms: 600_000 },
      ],
    });
    expect(p.history).toHaveLength(84);
    expect(p.history[0].day).toBe(shiftDayKey("2026-12-19", -83));
    expect(p.today).toEqual({
      minutes: 1.5,
      reviews: 10,
      speakingMinutes: 0,
      quizMinutes: 0,
      listeningMinutes: 0,
      goalMinutes: 20,
    });
    expect(p.week).toEqual({ minutes: 2.5, reviews: 15, activeDays: 2 });
  });

  it("counts a day with one very short review as a study day", () => {
    const p = buildProgress({ ...base, days: [{ day: "2026-12-19", reviews: 1, ms: 2_000 }] });
    expect(p.history.at(-1)).toEqual({ day: "2026-12-19", reviews: 1, minutes: 0.1 });
    expect(p.week.activeDays).toBe(1);
    const untimed = buildProgress({ ...base, days: [{ day: "2026-12-19", reviews: 1, ms: 0 }] });
    expect(untimed.week).toMatchObject({ activeDays: 1, minutes: 0.1 });
  });

  it("groups card states and computes the recall rate", () => {
    const p = buildProgress({
      ...base,
      retention: { remembered: 45, total: 50 },
      cards: [
        { state: 0, mature: false, count: 4 },
        { state: 1, mature: false, count: 2 },
        { state: 3, mature: false, count: 1 },
        { state: 2, mature: false, count: 6 },
        { state: 2, mature: true, count: 7 },
      ],
    });
    expect(p.cards).toEqual({ total: 20, new: 4, learning: 3, young: 6, mature: 7 });
    expect(p.retention).toEqual({ rate: 0.9, reviews: 50 });
  });

  it("has no recall rate without reviews", () => {
    expect(buildProgress(base).retention.rate).toBeNull();
  });
});

describe("shiftDayKey", () => {
  it("crosses months and years", () => {
    expect(shiftDayKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDayKey("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("buildReminderMessage", () => {
  it("stays quiet when nothing is due", () => {
    expect(buildReminderMessage({ dueCards: 0, reviewedToday: 0, streak: 5, studiedToday: false })).toBeNull();
  });

  it("names the cards, the minutes and a streak at risk", () => {
    expect(buildReminderMessage({ dueCards: 12, reviewedToday: 0, streak: 5, studiedToday: false })).toEqual({
      title: "12 cards waiting for you",
      body: "About 2 min. Keep your 5-day streak going.",
      url: "/vault",
    });
  });

  it("doesn't warn about a streak that a conversation already kept today", () => {
    const message = buildReminderMessage({ dueCards: 12, reviewedToday: 0, streak: 5, studiedToday: true });
    expect(message?.body).toBe("About 2 min. Review them before you forget.");
  });

  it("says 'still due' after some reviews today", () => {
    expect(buildReminderMessage({ dueCards: 1, reviewedToday: 8, streak: 5, studiedToday: true })).toEqual({
      title: "1 card still due today",
      body: "About 1 min. Review them before you forget.",
      url: "/vault",
    });
  });
});

describe("isAllowedPushEndpoint", () => {
  it("accepts the real push services", () => {
    for (const url of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://web.push.apple.com/QK9",
      "https://updates.push.services.mozilla.com/wpush/v2/x",
      "https://wns2-par02p.notify.windows.com/w/?token=x",
    ]) {
      expect(isAllowedPushEndpoint(url)).toBe(true);
    }
  });

  it("refuses anything that could reach another host", () => {
    for (const url of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com.evil.test/x",
      "https://evilfcm.googleapis.com.test/x",
      "https://169.254.169.254/latest",
      "https://fcm.googleapis.com:8443/x",
      "not a url",
    ]) {
      expect(isAllowedPushEndpoint(url)).toBe(false);
    }
  });
});

