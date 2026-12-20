import { describe, expect, it } from "vitest";
import {
  DEFAULT_REVIEW_SETTINGS,
  applyDailyNewLimit,
  countDueWithLimit,
  newCardsLeftToday,
  normalizeReviewSettings,
  resolveTimeZone,
  startOfDayInTimeZone,
  timeZoneFromRequest,
} from "@/lib/fsrs/daily-limit";

describe("applyDailyNewLimit", () => {
  const cards = [
    { id: "n1", state: 0 },
    { id: "r1", state: 2 },
    { id: "n2", state: 0 },
    { id: "l1", state: 1 },
    { id: "n3", state: 0 },
  ];

  it("keeps every review and only today's allowed new cards", () => {
    const result = applyDailyNewLimit(cards, (c) => c.state, 2);
    expect(result.cards.map((c) => c.id)).toEqual(["r1", "l1", "n1", "n2"]);
    expect(result.newShown).toBe(2);
    expect(result.newHeldBack).toBe(1);
  });

  it("shows no new cards once the limit is used up", () => {
    const result = applyDailyNewLimit(cards, (c) => c.state, 0);
    expect(result.cards.map((c) => c.id)).toEqual(["r1", "l1"]);
    expect(result.newHeldBack).toBe(3);
  });

  it("never goes below zero", () => {
    expect(applyDailyNewLimit(cards, (c) => c.state, -4).newShown).toBe(0);
  });
});

describe("daily counts", () => {
  it("subtracts cards already introduced today", () => {
    expect(newCardsLeftToday(15, 0)).toBe(15);
    expect(newCardsLeftToday(15, 12)).toBe(3);
    expect(newCardsLeftToday(15, 40)).toBe(0);
  });

  it("counts due with the limit for Today", () => {
    expect(countDueWithLimit({ dueReviews: 8, dueNew: 60, newLeft: 15 })).toEqual({
      due: 23,
      newHeldBack: 45,
    });
    expect(countDueWithLimit({ dueReviews: 3, dueNew: 4, newLeft: 15 })).toEqual({
      due: 7,
      newHeldBack: 0,
    });
  });
});

describe("normalizeReviewSettings", () => {
  it("falls back to defaults and clamps", () => {
    expect(normalizeReviewSettings(null)).toEqual(DEFAULT_REVIEW_SETTINGS);
    expect(normalizeReviewSettings({ newCardsPerDay: 0, sessionSize: 9999 })).toEqual({
      newCardsPerDay: 1,
      sessionSize: 200,
    });
    expect(normalizeReviewSettings({ newCardsPerDay: "10", sessionSize: "abc" })).toEqual({
      newCardsPerDay: 10,
      sessionSize: DEFAULT_REVIEW_SETTINGS.sessionSize,
    });
  });
});

describe("time zones", () => {
  it("rejects unknown zones", () => {
    expect(resolveTimeZone("Africa/Cairo")).toBe("Africa/Cairo");
    expect(resolveTimeZone("Not/AZone")).toBe("UTC");
    expect(resolveTimeZone(undefined)).toBe("UTC");
  });

  it("finds local midnight in Cairo", () => {
    // 2026-12-19 01:30 in Cairo (UTC+2) is 2026-12-18 23:30 UTC.
    const now = new Date("2026-12-18T23:30:00Z");
    expect(startOfDayInTimeZone(now, "Africa/Cairo").toISOString()).toBe(
      "2026-12-18T22:00:00.000Z",
    );
    expect(startOfDayInTimeZone(now, "UTC").toISOString()).toBe("2026-12-18T00:00:00.000Z");
  });

  it("handles a DST day", () => {
    // New York switches to EDT on 2026-03-08; midnight that day is still EST (UTC-5).
    const now = new Date("2026-03-08T18:00:00Z");
    expect(startOfDayInTimeZone(now, "America/New_York").toISOString()).toBe(
      "2026-03-08T05:00:00.000Z",
    );
  });

  it("uses the first midnight when midnight repeats", () => {
    // Havana falls back from 01:00 CDT to 00:00 CST on 2026-11-01, so midnight happens twice.
    const first = new Date("2026-11-01T04:30:00Z");
    const second = new Date("2026-11-01T05:30:00Z");
    expect(startOfDayInTimeZone(first, "America/Havana").toISOString()).toBe(
      "2026-11-01T04:00:00.000Z",
    );
    expect(startOfDayInTimeZone(second, "America/Havana").toISOString()).toBe(
      "2026-11-01T04:00:00.000Z",
    );
  });

  it("starts at the first real time when midnight is skipped", () => {
    // Havana springs forward at 00:00 on 2026-03-08: the day starts at 01:00 CDT (05:00Z).
    const now = new Date("2026-03-08T15:00:00Z");
    expect(startOfDayInTimeZone(now, "America/Havana").toISOString()).toBe(
      "2026-03-08T05:00:00.000Z",
    );
  });

  it("reads the zone cookie", () => {
    const request = new Request("https://x.test", {
      headers: { cookie: "a=1; fs_tz=Africa%2FCairo; b=2" },
    });
    expect(timeZoneFromRequest(request)).toBe("Africa/Cairo");
    expect(timeZoneFromRequest(new Request("https://x.test"))).toBe("UTC");
  });
});
